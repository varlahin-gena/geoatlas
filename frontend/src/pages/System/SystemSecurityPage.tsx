import { useEffect } from 'react';
import { AdminLayout } from '@/components/AdminLayout';
import '@/styles/system.css';
import { SystemSecurityTab } from './SystemSecurityTab';

export default function SystemSecurityPage() {
  useEffect(() => {
    document.title = 'ГеоАтлас: Безопасность';
  }, []);

  return (
    <AdminLayout
      className="ga-system"
      title="Безопасность"
      mainClassName="content"
      showSystemHealth={false}
    >
      <SystemSecurityTab />
    </AdminLayout>
  );
}