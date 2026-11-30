import { Platform } from 'react-native';
import { applyReminder, type Reminder } from '../data/reminders';

let queue: Promise<unknown> = Promise.resolve();
export function syncReminder(value: Reminder | null, ask = false): Promise<void> {
  const task = queue.catch(() => {}).then(async () => {
    if (Platform.OS === 'web') return;
    const notifications = await import('expo-notifications');
    notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });
    const identifier = 'damso-daily';
    await applyReminder({
      cancel: () => notifications.cancelScheduledNotificationAsync(identifier),
      permitted: async request => {
        if (Platform.OS === 'android') await notifications.setNotificationChannelAsync('daily', { name: '하루 한 번 담소', importance: notifications.AndroidImportance.DEFAULT });
        const permission = request ? await notifications.requestPermissionsAsync() : await notifications.getPermissionsAsync();
        return permission.granted || permission.ios?.status === notifications.IosAuthorizationStatus.PROVISIONAL;
      },
      schedule: async (hour, minute) => {
        await notifications.scheduleNotificationAsync({ identifier, content: { title: '오늘의 담소', body: '편한 시간에 오늘의 이야기를 남겨보세요.', sound: 'default' }, trigger: { type: notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: 'daily' } });
      },
    }, value, ask);
  });
  queue = task;
  return task;
}
