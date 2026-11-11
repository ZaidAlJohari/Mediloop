import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { foregroundFix } from './nearby-state';

// Called only by the controller's explicit Use my location action. One fix, no watcher.
export function locateNearby() {
  return foregroundFix({
    available: () => Platform.OS !== 'web' || (typeof navigator !== 'undefined' && !!navigator.geolocation),
    services: () => Location.hasServicesEnabledAsync(),
    permission: () => Location.requestForegroundPermissionsAsync(),
    position: async () => {
      const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { latitude: fix.coords.latitude, longitude: fix.coords.longitude, accuracy: fix.coords.accuracy };
    },
  });
}
