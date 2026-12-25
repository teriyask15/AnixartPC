import type { Anime4KPreset } from '../api/types';

const DISPLAY_SHADER = `
  @vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
    let points = array(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
    return vec4f(points[i], 0.0, 1.0);
  }

  @group(0) @binding(0) var frameSampler: sampler;
  @group(0) @binding(1) var frameTexture: texture_2d<f32>;

  @fragment fn fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
    return textureSample(frameTexture, frameSampler, pixel.xy / viewSize);
  }
`;

export interface RenderAnime4KOptions {
  signal: AbortSignal;
  onFrame: () => void;
  onError: (err: Error) => void;
}

const GPUTextureUsage_TEXTURE_BINDING = 0x04;
const GPUTextureUsage_COPY_DST = 0x02;
const GPUTextureUsage_RENDER_ATTACHMENT = 0x10;

export function computeTargetDimensions(
  nativeWidth: number,
  nativeHeight: number,
  preset: Anime4KPreset,
  displayWidth?: number,
  displayHeight?: number,
  dpr = 1,
): { width: number; height: number } {
  if (preset === 'cnnM') {
    return { width: nativeWidth, height: nativeHeight };
  }
  const maxScale = Math.max(1, Math.min(2, 3840 / nativeWidth, 2160 / nativeHeight));
  let effectiveScale = maxScale;
  if (displayWidth && displayHeight && displayWidth > 0 && displayHeight > 0) {
    const safeDpr = Math.max(1, Math.min(2, dpr || 1));
    const displayScale = Math.min(
      (displayWidth * safeDpr) / nativeWidth,
      (displayHeight * safeDpr) / nativeHeight,
    );
    effectiveScale = Math.max(1, Math.min(maxScale, displayScale));
  }
  return {
    width: Math.max(1, Math.round(nativeWidth * effectiveScale)),
    height: Math.max(1, Math.round(nativeHeight * effectiveScale)),
  };
}

export async function renderAnime4K(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  preset: Anime4KPreset,
  { signal, onFrame, onError }: RenderAnime4KOptions,
): Promise<void> {
  const gpu = (navigator as any).gpu;
  if (!gpu) throw new Error('WebGPU недоступен');

  const nativeWidth = video.videoWidth;
  const nativeHeight = video.videoHeight;
  if (!nativeWidth || !nativeHeight) {
    throw new Error('Размеры видео ещё не известны');
  }

  const a4k = await import('anime4k-webgpu');
  if (signal.aborted) return;

  const presetMap: Record<string, any> = {
    modeA: a4k.ModeA,
    modeB: a4k.ModeB,
    modeC: a4k.ModeC,
    modeAA: a4k.ModeAA,
    cnnM: a4k.CNNM,
    denoise: a4k.DenoiseCNNx2VL,
  };
  const Pipeline = presetMap[preset];
  if (!Pipeline) throw new Error(`Неизвестный пресет Anime4K: ${preset}`);

  const adapter = await gpu.requestAdapter();
  if (signal.aborted) return;
  if (!adapter) throw new Error('WebGPU адаптер недоступен');

  const device = await adapter.requestDevice();
  if (signal.aborted) {
    device.destroy();
    return;
  }

  let context: any = null;
  let inputTexture: any = null;
  let callbackId: number | undefined;
  let cleanedUp = false;
  let frameInFlight = false;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (callbackId !== undefined && typeof video.cancelVideoFrameCallback === 'function') {
      try {
        video.cancelVideoFrameCallback(callbackId);
      } catch {}
    }
    video.removeEventListener('seeked', onSeeked);
    try {
      inputTexture?.destroy();
    } catch {}
    try {
      context?.unconfigure();
    } catch {}
    try {
      device.destroy();
    } catch {}
  };

  signal.addEventListener('abort', cleanup, { once: true });

  const reportError = (err: unknown) => {
    if (signal.aborted) return;
    const error = err instanceof Error ? err : new Error(String(err));
    onError(error);
  };

  device.lost?.then((info: any) => {
    reportError(new Error(info?.message || 'WebGPU device lost'));
  });
  device.addEventListener?.('uncapturederror', (event: any) => {
    reportError(event?.error || 'WebGPU uncaptured error');
  });

  // Set exact aspect-preserving backing buffer resolution capped to actual display size BEFORE configuring WebGPU context
  const dispW = canvas.clientWidth || video.clientWidth || 0;
  const dispH = canvas.clientHeight || video.clientHeight || 0;
  const targetDimensions = computeTargetDimensions(
    nativeWidth,
    nativeHeight,
    preset,
    dispW,
    dispH,
    window.devicePixelRatio || 1,
  );
  const nativeDimensions = { width: nativeWidth, height: nativeHeight };
  canvas.width = targetDimensions.width;
  canvas.height = targetDimensions.height;

  device.pushErrorScope('validation');

  inputTexture = device.createTexture({
    size: [nativeDimensions.width, nativeDimensions.height],
    format: 'rgba16float',
    usage:
      GPUTextureUsage_TEXTURE_BINDING |
      GPUTextureUsage_COPY_DST |
      GPUTextureUsage_RENDER_ATTACHMENT,
  });

  const upscale = new Pipeline({
    device,
    inputTexture,
    nativeDimensions,
    targetDimensions,
  });

  const shader = device.createShaderModule({
    code: `const viewSize = vec2f(${targetDimensions.width}.0, ${targetDimensions.height}.0);\n${DISPLAY_SHADER}`,
  });

  context = canvas.getContext('webgpu');
  if (!context) {
    cleanup();
    throw new Error('WebGPU canvas недоступен');
  }

  const format = gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const output = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: shader, entryPoint: 'vertex' },
    fragment: { module: shader, entryPoint: 'fragment', targets: [{ format }] },
  });

  const bindings = device.createBindGroup({
    layout: output.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
      { binding: 1, resource: upscale.getOutputTexture().createView() },
    ],
  });

  function drawFrame() {
    if (signal.aborted || frameInFlight || document.hidden || video.readyState < video.HAVE_CURRENT_DATA) return;
    if (!video.videoWidth || !video.videoHeight) return;
    device.queue.copyExternalImageToTexture(
      { source: video },
      { texture: inputTexture },
      [nativeDimensions.width, nativeDimensions.height],
    );
    const encoder = device.createCommandEncoder();
    upscale.pass(encoder);
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: context.getCurrentTexture().createView(),
          loadOp: 'clear',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          storeOp: 'store',
        },
      ],
    });
    pass.setPipeline(output);
    pass.setBindGroup(0, bindings);
    pass.draw(3);
    pass.end();
    frameInFlight = true;
    device.queue.submit([encoder.finish()]);
    void device.queue.onSubmittedWorkDone().finally(() => {
      frameInFlight = false;
    });
  }

  function onSeeked() {
    if (signal.aborted) return;
    try {
      drawFrame();
    } catch (err) {
      reportError(err);
    }
  }

  function nextFrame() {
    if (signal.aborted) return;
    try {
      drawFrame();
      if (typeof video.requestVideoFrameCallback === 'function') {
        callbackId = video.requestVideoFrameCallback(nextFrame);
      }
    } catch (err) {
      reportError(err);
    }
  }

  // Render first frame (works even when paused) and validate before hiding native video
  drawFrame();
  const [validationError] = await Promise.all([
    device.popErrorScope(),
    device.queue.onSubmittedWorkDone(),
  ]);
  if (signal.aborted) return;
  if (validationError) throw new Error(validationError.message || String(validationError));

  onFrame();
  video.addEventListener('seeked', onSeeked);
  if (typeof video.requestVideoFrameCallback === 'function') {
    callbackId = video.requestVideoFrameCallback(nextFrame);
  }
}
