export function messageFixtures() {
  return JSON.parse(process.env.ADMIN_MESSAGE_FIXTURES ?? '{}') as {
    gift: { id: string; title: string }; privateBody: string; browserMessages: Record<string, string>
  }
}
