import { PageContainer } from '../components/layout/PageContainer';
import { Card } from '../components/ui/Card';

export default function AboutPage() {
  return (
    <PageContainer>
      <Card>
        <h1>About</h1>
        <p style={{ color: 'var(--text-muted)' }}>This page is coming soon.</p>
      </Card>
    </PageContainer>
  );
}
