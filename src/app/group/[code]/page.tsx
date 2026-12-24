import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GroupPage } from "@/components/group-page";
import { groupOrdersEnabled } from "@/services/groups";

export const metadata: Metadata = { title: "Group order" };
export const dynamic = "force-dynamic"; // the switch is read when the page is asked for

export default async function Group({ params }: { params: Promise<{ code: string }> }) {
  if (!groupOrdersEnabled()) notFound();
  return <GroupPage code={(await params).code.toUpperCase()} />;
}
