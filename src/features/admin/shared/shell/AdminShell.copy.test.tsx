// @vitest-environment happy-dom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADMIN_NAV_GROUPS } from "@/lib/admin-nav";

const header = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }));

vi.mock("@/lib/admin-session-lifecycle", () => ({
  useAdminSessionLifecycle: () => ({ token: "t", revision: 0 }),
}));
vi.mock("./AdminSidebar", () => ({ SidebarContent: () => null }));
vi.mock("./AdminCapabilityGate", () => ({
  AdminCapabilityGate: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./AdminNotifications", () => ({
  AdminNotificationDataBridge: () => null,
  AdminNotificationUnavailable: () => null,
}));
vi.mock("./AdminHeader", () => ({
  AdminHeaderBoundary: (props: Record<string, unknown>) => {
    header.props.push(props);
    return null;
  },
}));

import { AdminShell } from "./AdminShell";

afterEach(() => {
  cleanup();
  header.props = [];
});

// V01.1 frame m0NmRR: the Overview is titled "Ringkasan" in the header and the sidebar.
describe("Admin Overview copy (V01.1)", () => {
  it("titles /admin Ringkasan with the design subtitle", () => {
    render(
      <AdminShell currentPath="/admin">
        <div />
      </AdminShell>,
    );
    expect(header.props.at(-1)).toMatchObject({
      title: "Ringkasan",
      sectionTitle: "Ringkasan",
      subtitle: "Mulai dari pekerjaan yang membutuhkan keputusan.",
    });
  });

  it("labels the /admin nav item Ringkasan", () => {
    const item = ADMIN_NAV_GROUPS.flatMap((group) => group.items).find(
      (entry) => entry.href === "/admin",
    );
    expect(item?.label).toBe("Ringkasan");
  });
});
