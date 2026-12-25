import React from 'react';
import ReactDOM from 'react-dom/client';
import '../styles/theme.css';
import { MiniPlayerApp } from './MiniPlayerApp';
import { ErrorBoundary } from '../components/Common/ErrorBoundary';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <MiniPlayerApp />
    </ErrorBoundary>
  </React.StrictMode>,
);
