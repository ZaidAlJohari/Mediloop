import { useLocalSearchParams } from 'expo-router';
import { useDataUserId } from '@/features/auth/auth-provider';
import { AppointmentPrepScreen } from '@/features/appointments/prep-screen';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export default function AppointmentPrepRoute() {
  const userId = useDataUserId();
  const { id } = useLocalSearchParams<{ id?: string }>();
  if (!userId || typeof id !== 'string' || !UUID.test(id)) return null;
  return <AppointmentPrepScreen key={userId + id} userId={userId} appointmentId={id} />;
}
