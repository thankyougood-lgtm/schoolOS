import type { ReactNode } from 'react';

export function PageContainer({ children }: { children: ReactNode }) {
  return (
    <main className="page">
      <div className="container">{children}</div>
    </main>
  );
}
