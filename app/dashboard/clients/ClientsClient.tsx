"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Layers,
  Plus,
  Search,
  Users,
  Briefcase,
  DollarSign,
  Mail,
  TrendingUp,
  Trash2
} from "lucide-react";
import { fetchClientsPageAction, deleteClientAction } from "@/app/dashboard/clients/actions";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { ClientForm } from "@/components/clients/ClientForm";
import { formatCurrency } from "@/lib/utils";
import { useWorkspaceSlug } from "@/app/dashboard/workspace-context";
import { EmptyState } from "@/components/layout/EmptyState";
import { Pagination } from "@/components/layout/Pagination";
import type { ProjectListItem } from "@/lib/db/projects";
import type { Client, ClientStatus } from "@/lib/types";

const PAGE_SIZE = 5;

const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string; dot: string }> = {
  active: {
    label: "Active",
    bg: 'rgba(38,201,127,0.12)',
    text: '#26c97f',
    dot: '#26c97f'
  },
  paused: {
    label: "Paused",
    bg: 'rgba(231,157,19,0.12)',
    text: '#e79d13',
    dot: '#e79d13'
  },
  inactive: {
    label: "Inactive",
    bg: 'rgba(136,136,136,0.12)',
    text: '#888',
    dot: '#888'
  },
};

function StatusBadge({ status }: { status: ClientStatus }) {
  const config = STATUS_CONFIG[status] ?? STATUS_CONFIG.inactive;

  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium capitalize"
      style={{ background: config.bg, color: config.text }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: config.dot }} />
      {config.label}
    </span>
  );
}

function clientInitials(name: string): string {
  return name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
}

interface ClientsClientProps {
  initialClients: Client[];
  totalClients: number;
  projects: ProjectListItem[];
  isAdmin: boolean;
}

export default function ClientsClient({ initialClients, totalClients, projects: initialProjects, isAdmin }: ClientsClientProps) {
  const router = useRouter();
  const slug = useWorkspaceSlug();
  const confirm = useConfirm();
  const [clients, setClients] = useState<Client[]>(initialClients);
  const [total, setTotal] = useState(totalClients);
  const [projects, setProjects] = useState<ProjectListItem[]>(initialProjects);
  const [currentPage, setCurrentPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<ClientStatus | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const [previousInitialData, setPreviousInitialData] = useState({ initialClients, totalClients, initialProjects });
  if (previousInitialData.initialClients !== initialClients || previousInitialData.totalClients !== totalClients || previousInitialData.initialProjects !== initialProjects) {
    setPreviousInitialData({ initialClients, totalClients, initialProjects });
    setClients(initialClients);
    setTotal(totalClients);
    setProjects(initialProjects);
    setCurrentPage(0);
  }

  const fetchPage = useCallback(async (page: number) => {
    setLoading(true);
    try {
      const result = await fetchClientsPageAction(page, PAGE_SIZE);
      setClients(result.clients);
      setTotal(result.total);
      setProjects(result.projects);
      setCurrentPage(page);
    } finally {
      setLoading(false);
    }
  }, []);

  const activeProjectCount = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of projects) {
      if (p.client_id && p.status === "active") {
        map[p.client_id] = (map[p.client_id] ?? 0) + 1;
      }
    }
    return map;
  }, [projects]);

  // Calculate stats from current page
  const activeClients = clients.filter(c => c.status === "active").length;
  const totalMonthlyRevenue = clients.reduce((sum, client) => sum + (client.monthly_rate || 0), 0);
  const totalActiveProjects = Object.values(activeProjectCount).reduce((sum, count) => sum + count, 0);

  // Filter clients (client-side on current page)
  const filteredClients = useMemo(() => {
    let filtered = filter === "all" ? clients : clients.filter((c) => c.status === filter);

    if (searchQuery) {
      filtered = filtered.filter(c =>
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.email && c.email.toLowerCase().includes(searchQuery.toLowerCase()))
      );
    }

    return filtered;
  }, [clients, filter, searchQuery]);

  // The insert already returned the finished row, so show it now.
  //
  // This used to throw `client` away and then pay two MORE server round trips —
  // revalidateDashboard() and fetchPage(0) — before the user saw anything. With
  // functions in Washington and the database in Sydney that was the visible
  // ~2s wait. createClientAction already revalidates server-side, so the extra
  // calls bought nothing.
  //
  // Only page 0 can be rebuilt locally; from any other page we genuinely have to
  // ask the server what page 0 looks like.
  async function handleClientAdded(client: Client) {
    setAddOpen(false);
    if (currentPage !== 0) {
      await fetchPage(0);
      return;
    }
    // Never trim back to PAGE_SIZE here — that silently dropped a row once the
    // page was full, so adding a second client made one disappear from the
    // table. Show every row, and only re-read the page when it has genuinely
    // overflowed.
    const overflowed = clients.length + 1 > PAGE_SIZE;
    setClients((prev) => [client, ...prev]);
    setTotal((t) => t + 1);
    if (overflowed) await fetchPage(0);
  }

  async function handleDelete(client: Client) {
    await confirm({
      title: `Delete ${client.name}?`,
      description:
        "This removes the client permanently, including their portal login. It cannot be undone.",
      confirmLabel: "Delete client",
      variant: "destructive",
      // Thrown errors stay inside the dialog, so "still has 3 invoices" is shown
      // where the admin is looking instead of vanishing behind a closed modal.
      onConfirm: async () => {
        const snapshot = clients;
        const hadLaterPages = total > PAGE_SIZE;
        // Drop it from the table first — a delete has nothing to wait for, and
        // the row is restored below if the server refuses.
        setClients((prev) => prev.filter((c) => c.id !== client.id));
        setTotal((t) => Math.max(0, t - 1));
        try {
          await deleteClientAction(client.id);
          // Only re-read when a row from a later page has to move up.
          if (hadLaterPages) await fetchPage(currentPage);
        } catch (err) {
          setClients(snapshot);
          setTotal((t) => t + 1);
          throw err;
        }
      },
    });
  }

  return (
    <div className="flex flex-col h-full bg-[var(--bg-page)]">

      {/* Header toolbar */}
      <div className="flex items-center justify-between px-4 sm:px-8 min-h-[76px] border-b border-[var(--border-subtle)] shrink-0 gap-4 bg-[var(--bg-sidebar)]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-[var(--tint-accent)] flex items-center justify-center shrink-0">
            <Layers size={15} className="text-[var(--accent)]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">Clients</h1>
            <p className="hidden sm:block text-[11px] text-[var(--text-faint)] mt-0.5">
              Manage client records and workspace access
            </p>
          </div>
        </div>
        {isAdmin && (
          <button
            onClick={() => setAddOpen(true)}
            className="shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium
              bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]
              transition-colors duration-150"
          >
            <Plus size={14} />
            Add Client
          </button>
        )}
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8">

          {/* Stats cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-5 sm:mb-6">
            <div className="min-h-[148px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-sm)] transition-colors duration-200">
              <div className="flex items-center justify-between mb-5">
                <span className="text-[11px] font-medium text-[var(--text-faint)] uppercase tracking-[0.08em]">Total Clients</span>
                <div className="h-8 w-8 rounded-lg bg-[var(--tint-accent)] flex items-center justify-center">
                  <Users size={14} className="text-[var(--accent)]" />
                </div>
              </div>
              <p className="text-[28px] leading-none font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">{total}</p>
            </div>

            <div className="min-h-[148px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-sm)] transition-colors duration-200">
              <div className="flex items-center justify-between mb-5">
                <span className="text-[11px] font-medium text-[var(--text-faint)] uppercase tracking-[0.08em]">Active Clients</span>
                <div className="h-8 w-8 rounded-lg bg-[var(--tint-green)] flex items-center justify-center">
                  <TrendingUp size={14} className="text-[var(--status-done)]" />
                </div>
              </div>
              <p className="text-[28px] leading-none font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">{activeClients}</p>
              <p className="text-[11px] text-[var(--text-faint)] mt-1">{total > 0 ? Math.round((activeClients / total) * 100) : 0}% of total</p>
            </div>

            <div className="min-h-[148px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-sm)] transition-colors duration-200">
              <div className="flex items-center justify-between mb-5">
                <span className="text-[11px] font-medium text-[var(--text-faint)] uppercase tracking-[0.08em]">Active Projects</span>
                <div className="h-8 w-8 rounded-lg bg-[var(--tint-accent)] flex items-center justify-center">
                  <Briefcase size={14} className="text-[var(--accent)]" />
                </div>
              </div>
              <p className="text-[28px] leading-none font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">{totalActiveProjects}</p>
            </div>

            <div className="min-h-[148px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-sm)] transition-colors duration-200">
              <div className="flex items-center justify-between mb-5">
                <span className="text-[11px] font-medium text-[var(--text-faint)] uppercase tracking-[0.08em]">Monthly Revenue</span>
                <div className="h-8 w-8 rounded-lg bg-[var(--tint-orange)] flex items-center justify-center">
                  <DollarSign size={14} className="text-[var(--priority-high)]" />
                </div>
              </div>
              <p className="text-[28px] leading-none font-semibold tracking-tight text-[var(--text-primary)] tabular-nums truncate">{formatCurrency(totalMonthlyRevenue)}</p>
            </div>
          </div>

          {/* Search and Filter */}
          <div className="flex flex-col sm:flex-row gap-3 mb-5 sm:mb-6">
            <div className="relative flex-1 h-10">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-faint)]" />
              <input
                type="text"
                placeholder="Search clients by name or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="block h-10 w-full pl-10 pr-3 rounded-lg leading-10
                  bg-[var(--bg-input)] border border-[var(--border-default)]
                  text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)]
                  focus:outline-none focus:border-[var(--accent-border)]
                  transition-colors duration-150"
              />
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 sm:pb-0">
              {["all", "active", "paused", "inactive"].map((filterValue) => (
                <button
                  key={filterValue}
                  onClick={() => setFilter(filterValue as ClientStatus | "all")}
                  className={`h-11 shrink-0 px-3.5 rounded-lg text-[12px] font-medium transition-colors duration-150
                    ${filter === filterValue
                      ? 'bg-[var(--accent)] text-white shadow-sm'
                      : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent hover:border-[var(--border-subtle)]'}`}
                >
                  {filterValue === "all" ? "All" : filterValue.charAt(0).toUpperCase() + filterValue.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Clients Table */}
          {filteredClients.length === 0 && !loading ? (
            <div className="text-center py-12">
              <p className="text-[13px] text-[var(--text-muted)] mb-2">
                {searchQuery || filter !== "all" ? "No clients found" : "No clients yet"}
              </p>
              {isAdmin && !searchQuery && filter === "all" && (
                <button
                  onClick={() => setAddOpen(true)}
                  className="text-[12px] text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors duration-150"
                >
                  Add your first client →
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] overflow-hidden shadow-[var(--shadow-sm)]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px]">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
                      <th className="px-3 sm:px-5 py-3 text-left text-[11px] font-medium text-[var(--text-faint)] uppercase tracking-[0.06em]">
                        Client
                      </th>
                      <th className="px-3 sm:px-5 py-3 text-left text-[11px] font-medium text-[var(--text-faint)] uppercase tracking-[0.06em] hidden sm:table-cell">
                        Contact
                      </th>
                      <th className="px-3 sm:px-5 py-3 text-left text-[11px] font-medium text-[var(--text-faint)] uppercase tracking-[0.06em]">
                        Status
                      </th>
                      <th className="px-3 sm:px-5 py-3 text-left text-[11px] font-medium text-[var(--text-faint)] uppercase tracking-[0.06em] hidden md:table-cell">
                        Monthly Rate
                      </th>
                      <th className="px-3 sm:px-5 py-3 text-left text-[11px] font-medium text-[var(--text-faint)] uppercase tracking-[0.06em] hidden lg:table-cell">
                        Active Projects
                      </th>
                      <th className="px-3 sm:px-5 py-3 w-20" />
                    </tr>
                  </thead>
                  <tbody className={loading ? 'opacity-50 pointer-events-none' : ''}>
                    {filteredClients.map((client) => {
                      const status = (client.status ?? "inactive") as ClientStatus;
                      const projectCount = activeProjectCount[client.id] ?? 0;

                      return (
                        <tr
                          key={client.id}
                          onClick={() => router.push(`/${slug}/clients/${client.id}`)}
                          className="group border-b border-[var(--border-subtle)] last:border-0
                            hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors duration-[120ms]"
                        >
                          <td className="px-3 sm:px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-lg border border-[var(--accent-border)] bg-[var(--tint-accent)]
                                flex items-center justify-center flex-shrink-0 text-[11px] font-semibold text-[var(--accent)]">
                                {clientInitials(client.name)}
                              </div>
                              <div className="min-w-0">
                                <span className="text-[13px] font-medium text-[var(--text-primary)] block truncate">
                                  {client.name}
                                </span>
                                {client.email && (
                                  <span className="text-[11px] text-[var(--text-faint)] block truncate sm:hidden">
                                    {client.email}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="px-3 sm:px-5 py-3.5 hidden sm:table-cell">
                            <div className="min-w-0">
                              {client.email ? (
                                <div className="flex items-center gap-1.5">
                                  <Mail size={12} className="text-[var(--text-faint)] flex-shrink-0" />
                                  <span className="text-[12px] text-[var(--text-muted)] truncate">
                                    {client.email}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[12px] text-[var(--text-disabled)]">—</span>
                              )}
                            </div>
                          </td>

                          <td className="px-3 sm:px-5 py-3.5">
                            <StatusBadge status={status} />
                          </td>

                          <td className="px-3 sm:px-5 py-3.5 hidden md:table-cell">
                            {client.monthly_rate != null ? (
                              <span className="text-[13px] text-[var(--text-primary)] font-medium tabular-nums">
                                {formatCurrency(client.monthly_rate)}
                              </span>
                            ) : (
                              <span className="text-[12px] text-[var(--text-disabled)]">—</span>
                            )}
                          </td>

                          <td className="px-3 sm:px-5 py-3.5 hidden lg:table-cell">
                            {projectCount > 0 ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium"
                                style={{ background: 'rgba(94,106,210,0.12)', color: '#5e6ad2' }}>
                                <Briefcase size={10} />
                                {projectCount} {projectCount === 1 ? 'project' : 'projects'}
                              </span>
                            ) : (
                              <span className="text-[12px] text-[var(--text-disabled)]">—</span>
                            )}
                          </td>

                          <td className="px-3 sm:px-5 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {isAdmin && (
                                <button
                                  type="button"
                                  aria-label={`Delete ${client.name}`}
                                  // The row itself navigates to the client, so the
                                  // click must not bubble up to it.
                                  onClick={(e) => { e.stopPropagation(); handleDelete(client); }}
                                  className="p-1.5 rounded-md text-[var(--text-disabled)]
                                    opacity-0 group-hover:opacity-100 focus-visible:opacity-100
                                    hover:bg-[var(--tint-red)] hover:text-[var(--priority-urgent)]
                                    focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-ring)]
                                    transition-colors duration-150"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                              <ChevronRight size={14} className="text-[var(--text-disabled)] group-hover:text-[var(--text-faint)]
                                transition-colors duration-150" />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                loading={loading}
                onPageChange={fetchPage}
              />
            </div>
          )}
        </div>
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="
          bg-[var(--bg-sidebar)] border border-[var(--border-default)] rounded-xl
          shadow-[var(--shadow-modal)] p-0 gap-0 w-[calc(100vw-24px)] max-w-[520px]
          max-h-[92vh] sm:max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between px-4 sm:px-6 pt-5 pb-4
            border-b border-[var(--border-subtle)]">
            <div>
              <h3 className="text-[15px] font-medium text-[var(--text-primary)]">Add Client</h3>
              <p className="text-[11px] text-[var(--text-faint)] mt-1">Add a new client to your workspace</p>
            </div>
          </div>
          <div className="p-4 sm:p-6">
            <ClientForm onSuccess={handleClientAdded} onCancel={() => setAddOpen(false)} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
