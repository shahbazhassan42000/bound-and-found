import type { Metadata } from 'next';
import type { AlertSettings } from '@contract';
import { Notice } from '@/components/narrow-page';
import { read, requireStaff } from '@/lib/server-api';
import { AlertsForm } from './alerts-form';

export const metadata: Metadata = { title: 'Email alerts' };

export default async function AlertsPage() {
  const me = await requireStaff();
  const [settings, health] = await Promise.all([
    read<AlertSettings>('/api/manage/alerts'),
    read<{ email: 'on' | 'off' }>('/api/health'),
  ]);
  return (
    <>
      <h1 className="text-[34px]">Email alerts</h1>
      <p className="mt-3 text-[17px] text-slate">
        They go to {me.email}, and are all on until you turn them off. Other
        librarians choose their own.
      </p>
      {health.email === 'off' && (
        <div className="mt-6">
          <Notice>
            The library cannot send email yet, so none of these will arrive. Its
            SMTP password still has to be set.
          </Notice>
        </div>
      )}
      <div className="mt-9">
        <AlertsForm settings={settings} isAdmin={me.role === 'admin'} />
      </div>
    </>
  );
}
