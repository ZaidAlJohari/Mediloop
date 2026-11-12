import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth/auth-provider';
import { AppointmentPrepScreen } from '@/features/appointments/prep-screen';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export default function AppointmentPrepRoute() {
  const { session } = useAuth();
  const { id } = useLocalSearchParams<{ id?: string }>();
  if (!session || typeof id !== 'string' || !UUID.test(id)) return null;
  return <AppointmentPrepScreen key={session.user.id + id} userId={session.user.id} appointmentId={id} />;
}
