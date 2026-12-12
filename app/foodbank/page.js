import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE, verifySession } from '@/src/server/auth.js';
import Console from './Console';

export const metadata = { title: 'Food bank console' };

// Staff only: checked on the server for every request.
export default async function FoodBankPage() {
  const session = verifySession((await cookies()).get(COOKIE)?.value);
  if (!session) redirect('/login');
  return <Console staff={session.email} />;
}
