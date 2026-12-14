import { redirect } from "next/navigation";

export default async function EventDrawRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/admin/quick-draw?eventId=${encodeURIComponent(id)}`);
}
