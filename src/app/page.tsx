import { App } from "@/components/app";
import { groupOrdersEnabled } from "@/services/groups";

export const dynamic = "force-dynamic"; // reads the group orders switch when the page is asked for

export default function Home() {
  return <App groupOrders={groupOrdersEnabled()} />;
}
