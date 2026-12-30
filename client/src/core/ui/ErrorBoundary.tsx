import { Component } from 'react';
import type { ReactNode } from 'react';

/**
 * Safety net around the whole site: without it, an error while drawing a screen leaves the page
 * empty. The game goes on at the server, so reloading is enough to come back to it.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('unknown') };
  }

  override render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return (
      <main className="card" role="alert">
        <h1>L’écran a planté</h1>
        <p>
          La partie continue et ta place est gardée : recharge la page, sans fermer cet onglet, pour
          y revenir.
        </p>
        <p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Recharger
          </button>
        </p>
        <details>
          <summary>Détail de l’erreur, à envoyer si ça recommence</summary>
          <pre>{error instanceof Error ? (error.stack ?? error.message) : String(error)}</pre>
        </details>
      </main>
    );
  }
}
