export const metadata = { title: "Shrulik", description: "Shrulik checks your prompts before Claude works on them." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body style={{ fontFamily: "system-ui", margin: 0 }}>{children}</body></html>);
}
