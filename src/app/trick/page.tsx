import type { Metadata } from "next";
import { attackList } from "@/agent/attacks";
import { TrickBoard } from "@/components/trick-board";

export const metadata: Metadata = { title: "Try to trick Genie" };

export default function TrickPage() {
  return <TrickBoard attacks={attackList()} />;
}
