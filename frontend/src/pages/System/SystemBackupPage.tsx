import { useEffect } from 'react';
import { AdminLayout } from '@/components/AdminLayout';
import '@/styles/system.css';
import { SystemBackupTab } from './SystemBackupTab';

export default function SystemBackupPage() {
  useEffect(() => {
    document.title = 'ГеоАтлас: Резервные копии';
  }, []);

  return (
    <AdminLayout
      className="ga-system"
      title="Резервные копии"
      mainClassName="content"
      showSystemHealth={false}
    >
      <SystemBackupTab />
    </AdminLayout>
  );
}
