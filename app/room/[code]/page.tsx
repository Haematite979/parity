import { redirect } from "next/navigation";
import { getSessionUserFromHeaders } from "@/lib/auth";
import RoomLobby from "@/components/RoomLobby";

// Session-dependent page: never prerender.
export const dynamic = "force-dynamic";

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const session = await getSessionUserFromHeaders();
  if (!session) redirect("/login");

  return <RoomLobby code={code.toUpperCase()} />;
}
