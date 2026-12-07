import './globals.css';
export const metadata = { title: 'Smart Grocery', manifest: '/manifest.webmanifest' };
export const viewport = { themeColor: '#059669' };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
