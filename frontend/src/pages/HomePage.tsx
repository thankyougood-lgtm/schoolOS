import { PageContainer } from '../components/layout/PageContainer';
import { Card } from '../components/ui/Card';

export default function HomePage() {
  return (
    <PageContainer>
      <Card>
        <h1>Home</h1>
        <p style={{ color: 'var(--text-muted)' }}>
          Home page — plan pending approval.
        </p>
      </Card>
    </PageContainer>
  );
}
