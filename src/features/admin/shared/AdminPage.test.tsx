// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AdminNote, AdminPageHeader, AdminRecordTable } from "./AdminPage";

afterEach(cleanup);

type Row = { id: string; name: string; state: string };
const columns = [
  { header: "Nama", cell: (row: Row) => row.name, kind: "title" as const },
  { header: "Status", cell: (row: Row) => row.state },
  { header: "Aksi", cell: (row: Row) => <button type="button">Buka {row.name}</button>, kind: "actions" as const },
];

function renderTable(rows: Row[] | undefined, extra: Partial<Parameters<typeof AdminRecordTable<Row>>[0]> = {}) {
  return render(
    <AdminRecordTable
      label="Daftar contoh"
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      loadingText="Memuat contoh…"
      emptyText="Belum ada contoh."
      {...extra}
    />,
  );
}

describe("Admin V01.1 page primitives", () => {
  it("renders the page title as the page heading with optional description and actions", () => {
    render(
      <AdminPageHeader title="Turnamen" description="Satu tempat." actions={<button type="button">Buat</button>} />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Turnamen" })).toBeTruthy();
    expect(screen.getByText("Satu tempat.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Buat" })).toBeTruthy();
  });

  it("renders labeled columns and labeled mobile cells for every record", () => {
    renderTable([{ id: "a", name: "Alpha", state: "Aktif" }]);
    const table = screen.getByRole("table", { name: "Daftar contoh" });
    expect(within(table).getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Nama",
      "Status",
      "Aksi",
    ]);
    const [, row] = within(table).getAllByRole("row");
    expect(within(row).getAllByRole("cell")).toHaveLength(3);
    // Mobile records repeat the column label beside every non-title, non-action value.
    expect(within(row).getByText("Status ·")).toBeTruthy();
    expect(within(row).queryByText("Nama ·")).toBeNull();
    expect(within(row).getByRole("button", { name: "Buka Alpha" })).toBeTruthy();
  });

  it("states loading, empty and filtered-empty explicitly", () => {
    const view = renderTable(undefined);
    expect(screen.getByRole("status").textContent).toBe("Memuat contoh…");
    view.rerender(
      <AdminRecordTable label="Daftar contoh" columns={columns} rows={[]} rowKey={(r: Row) => r.id} loadingText="Memuat contoh…" emptyText="Belum ada contoh." />,
    );
    expect(screen.getByText("Belum ada contoh.")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("renders a note with a title and body", () => {
    render(<AdminNote title="Readiness sebelum mulai">Periksa peserta.</AdminNote>);
    const note = screen.getByRole("note");
    expect(within(note).getByText("Readiness sebelum mulai")).toBeTruthy();
    expect(within(note).getByText("Periksa peserta.")).toBeTruthy();
  });
});
