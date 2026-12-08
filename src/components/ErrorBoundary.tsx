import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button } from '@capra/core';
import { recordThrown } from '../lib/clientErrors';
import { DiagnosticsModal } from './DiagnosticsModal';

/** `outsideRouter`: the app-wide boundary sits outside BrowserRouter, where a <Link> would throw. */
export function ErrorFallback({ error, outsideRouter }: { error: Error; outsideRouter?: boolean }) {
  const [diag, setDiag] = useState(false);
  return (
    <div>
      <Alert appearance="danger" title="This page hit an error">{error.message}</Alert>
      <div className="row">
        <Button onClick={() => window.location.reload()}>Reload page</Button>
        {/* Spec 061 D1: the error is in client/errors.json of the bundle. */}
        <Button variant="secondary" onClick={() => setDiag(true)}>Download diagnostics…</Button>
        {!outsideRouter && <Link to="/">Go to Overview</Link>}
      </div>
      {diag && <DiagnosticsModal onClose={() => setDiag(false)} />}
    </div>
  );
}

interface Props { children?: ReactNode; error?: Error | null; outsideRouter?: boolean }
interface State { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: this.props.error ?? null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
    // Spec 061 D3: the in-memory client error buffer (client/errors.json); the component stack names where it broke.
    recordThrown('boundary', error, [error.stack?.split('\n').slice(0, 4).join('\n'), info.componentStack?.trim().split('\n').slice(0, 6).join('\n')].filter(Boolean).join('\n--\n'));
  }

  render() {
    if (this.state.error) return <ErrorFallback error={this.state.error} outsideRouter={this.props.outsideRouter} />;
    return this.props.children;
  }
}
