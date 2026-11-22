import { notFound } from "next/navigation";
import { getCell, snapshot } from "@/lib/data";
import { CellDetail } from "./cell-detail";

export function generateStaticParams() {
  return snapshot.cells.map((c) => ({ id: c.id }));
}

export default async function CellPage({ params }: PageProps<"/cells/[id]">) {
  const { id } = await params;
  const cell = getCell(id);
  if (!cell) notFound();
  return <CellDetail id={cell.id} />;
}
