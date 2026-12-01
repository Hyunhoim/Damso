export type Reminder = { time: string; enabled: boolean };
type ReminderDevice = { cancel: () => Promise<void>; permitted: (ask: boolean) => Promise<boolean>; schedule: (hour: number, minute: number) => Promise<void> };

export async function applyReminder(device: ReminderDevice, value: Reminder | null, ask = false) {
  await device.cancel();
  if (!value?.enabled) return;
  if (!/^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(value.time)) throw new Error('알림 시간을 확인해주세요.');
  if (!await device.permitted(ask)) throw new Error('휴대폰 설정에서 담소 알림을 허용해주세요. 앱 안의 새 소식은 계속 확인할 수 있어요.');
  const [hour, minute] = value.time.split(':').map(Number);
  await device.schedule(hour, minute);
}
