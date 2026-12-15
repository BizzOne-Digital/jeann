import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * The admin menu has always had a "Transactions" item, but the transactions (and each transaction's workflow, steps,
 * documents, fees and stages) live in the employee workspace. The link opened a page that did not exist
 * (reported 2026-11-30: "I can't find the active workflow in the admin"), so it now goes to the real list.
 */
export default function AdminTransactionsPage() {
  redirect("/workspace/transactions");
}
