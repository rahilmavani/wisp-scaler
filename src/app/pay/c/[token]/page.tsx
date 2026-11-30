import { PayPage } from "@/components/pay-page";

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PayPage url={`/api/pay/c/${encodeURIComponent(token)}`} />;
}
