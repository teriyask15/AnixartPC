import type { Client as RpcClient } from '@xhayper/discord-rpc';

const RPC_CLIENT_ID = '1372649290438148137';

export interface DiscordActivityInput {
  details: string;
  state: string;
  largeImageKey?: string;
  largeImageText?: string;
  startTimestamp?: number;
}

export class DiscordRpcManager {
  private client: RpcClient | null = null;
  private enabled = false;
  private connecting = false;

  public async setEnabled(enabled: boolean): Promise<void> {
    this.enabled = enabled;
    if (!enabled) {
      await this.disconnect();
      return;
    }
    await this.ensureConnected();
  }

  private async ensureConnected(): Promise<boolean> {
    if (!this.enabled) return false;
    if (this.client?.isConnected) return true;
    if (this.connecting) return false;
    this.connecting = true;
    try {
      const rpc = require('@xhayper/discord-rpc') as typeof import('@xhayper/discord-rpc');
      this.client = new rpc.Client({ clientId: RPC_CLIENT_ID, transport: { type: 'ipc' } });
      await this.client.login();
      return true;
    } catch {
      this.client = null;
      return false;
    } finally {
      this.connecting = false;
    }
  }

  public async setActivity(input: DiscordActivityInput | null): Promise<boolean> {
    if (!this.enabled) return false;
    if (!input) {
      try {
        await this.client?.user?.clearActivity();
      } catch {}
      return true;
    }
    const ok = await this.ensureConnected();
    if (!ok || !this.client?.user) return false;
    try {
      await this.client.user.setActivity({
        type: 3, // Watching
        details: input.details.slice(0, 128),
        state: input.state.slice(0, 128),
        largeImageKey: input.largeImageKey || 'anixart',
        largeImageText: (input.largeImageText || 'Anixart PC').slice(0, 128),
        startTimestamp: input.startTimestamp,
        instance: false,
      });
      return true;
    } catch {
      return false;
    }
  }

  public async disconnect(): Promise<void> {
    try {
      await this.client?.destroy();
    } catch {}
    this.client = null;
  }
}
