import { useEffect } from 'react';
import { AdminLayout } from '@/components/AdminLayout';
import '@/styles/system.css';
import { SECURITY_PAGE_SUBTITLE } from './securityDisplay';
import { SystemSecurityTab } from './SystemSecurityTab';

export default function SystemSecurityPage() {
  useEffect(() => {
    document.title = 'ГеоАтлас: Безопасность';
  }, []);

  return (
    <AdminLayout
      className="ga-system ga-security"
      title="Безопасность"
      subtitle={SECURITY_PAGE_SUBTITLE}
      mainClassName="content"
      showSystemHealth={false}
    >
      <SystemSecurityTab />
    </AdminLayout>
  );
}