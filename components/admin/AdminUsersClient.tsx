"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
    faBan,
    faCalendar,
    faCircleCheck,
    faEnvelope,
    faMagnifyingGlass,
    faPhone,
    faRotateLeft,
    faShieldHalved,
    faUsers,
} from "@fortawesome/free-solid-svg-icons";
import { apiGet, apiPost } from "@/lib/apiClient";
import AdminActionModal, {
    type AdminModalField,
} from "@/components/admin/AdminActionModal";
import {
    AdminEmptyState,
    AdminErrorState,
    AdminLoadingState,
    AdminPageHeader,
    AdminRefreshButton,
    AdminStatCard,
} from "@/components/admin/AdminUi";
import UserAvatar from "@/components/account/UserAvatar";
import PaginationControls from "@/components/common/PaginationControls";

const USERS_ENDPOINT = "/admin-panel/users/";
const PAGE_SIZE = 20;

type UserFilters = {
    search: string;
    role: string;
    isBanned: string;
    emailVerified: string;
    phoneVerified: string;
};

const DEFAULT_FILTERS: UserFilters = {
    search: "",
    role: "",
    isBanned: "",
    emailVerified: "",
    phoneVerified: "",
};

type UserModal =
    | {
        type: "ban" | "unban";
        id: string | number;
        name: string;
    }
    | null;

type AdminUserSummary = {
    id: number;
    phone: string | null;
    email: string | null;
    full_name: string;
    role: "user" | "moderator" | "admin";
    is_active: boolean;
    email_verified: boolean;
    phone_verified: boolean;
    is_banned: boolean;
    banned_reason: string | null;
    is_staff: boolean;
    date_joined: string;
    avatar_url?: string | null;
};

type AdminUserTotals = {
    total: number;
    email_verified: number;
    phone_verified: number;
    banned: number;
    staff: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function getArray(data: unknown): AdminUserSummary[] {
    if (Array.isArray(data)) return data;

    if (!isRecord(data)) return [];
    if (Array.isArray(data.results)) return data.results;
    if (Array.isArray(data.data)) return data.data;
    if (Array.isArray(data.users)) return data.users;

    return [];
}

function getTotals(data: unknown): AdminUserTotals | null {
    if (!isRecord(data) || !isRecord(data.summary)) return null;

    const { total, email_verified, phone_verified, banned, staff } = data.summary;
    if (
        typeof total !== "number" ||
        typeof email_verified !== "number" ||
        typeof phone_verified !== "number" ||
        typeof banned !== "number" ||
        typeof staff !== "number" ||
        ![total, email_verified, phone_verified, banned, staff].every((count) => Number.isInteger(count) && count >= 0)
    ) {
        return null;
    }

    return { total, email_verified, phone_verified, banned, staff };
}

function getUserName(user: AdminUserSummary) {
    return user.full_name || user.phone || user.email || "QOT user";
}

function getErrorMessage(error: unknown, fallback: string) {
    return error instanceof Error && error.message ? error.message : fallback;
}

function formatDate(value: string) {
    if (!value) return "Unknown";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Unknown";

    return date.toLocaleDateString("en-UG", {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}

function roleClass(role: string) {
    const value = String(role || "user").toLowerCase();
    if (value === "admin") return "bg-violet-50 text-violet-700";
    if (value === "moderator") return "bg-blue-50 text-blue-700";
    return "bg-slate-100 text-slate-700";
}

function ContactVerificationBadge({ channel, contact, verified }: {
    channel: "Email" | "Phone";
    contact: string | null;
    verified: boolean;
}) {
    const status = !contact ? "not provided" : verified ? "verified" : "unverified";
    const color = !contact
        ? "bg-slate-100 text-slate-600"
        : verified ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700";

    return <span className={`rounded-full px-3 py-1 text-[9px] font-black uppercase tracking-wider ${color}`}>{channel} {status}</span>;
}

export default function AdminUsersClient() {
    const [users, setUsers] = useState<AdminUserSummary[]>([]);
    const [search, setSearch] = useState("");
    const [role, setRole] = useState("");
    const [isBanned, setIsBanned] = useState("");
    const [emailVerified, setEmailVerified] = useState("");
    const [phoneVerified, setPhoneVerified] = useState("");
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState("");
    const [error, setError] = useState("");
    const [modal, setModal] = useState<UserModal>(null);
    const [modalValues, setModalValues] = useState<Record<string, string>>({});
    const [modalError, setModalError] = useState("");
    const [page, setPage] = useState(1);
    const [totalCount, setTotalCount] = useState(0);
    const [totals, setTotals] = useState<AdminUserTotals | null>(null);

    function currentFilters(): UserFilters {
        return { search, role, isBanned, emailVerified, phoneVerified };
    }

    function buildEndpoint(pageNumber: number, values: UserFilters) {
        const params = new URLSearchParams();
        if (values.search.trim()) params.set("search", values.search.trim());
        if (values.role) params.set("role", values.role);
        if (values.isBanned) params.set("is_banned", values.isBanned);
        if (values.emailVerified) params.set("email_verified", values.emailVerified);
        if (values.phoneVerified) params.set("phone_verified", values.phoneVerified);
        params.set("page", String(pageNumber));
        params.set("page_size", String(PAGE_SIZE));

        return `${USERS_ENDPOINT}?${params.toString()}`;
    }

    async function loadUsers(pageNumber = page, values = currentFilters()) {
        setLoading(true);
        setError("");

        try {
            const data = await apiGet<unknown>(buildEndpoint(pageNumber, values));
            const rows = getArray(data);
            const summary = getTotals(data);
            setUsers(rows);
            setTotals(summary);
            setTotalCount(
                summary?.total ?? (isRecord(data) && Number.isFinite(Number(data.count))
                    ? Number(data.count)
                    : rows.length)
            );
            setPage(pageNumber);
        } catch (error: unknown) {
            setError(getErrorMessage(error, "Failed to load users."));
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void loadUsers(1, DEFAULT_FILTERS);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function openUserModal(type: "ban" | "unban", user: AdminUserSummary) {
        setModal({
            type,
            id: user.id,
            name: getUserName(user),
        });
        setModalValues({ reason: "" });
        setModalError("");
    }

    async function confirmUserModal() {
        if (!modal) return;

        if (modal.type === "ban" && !modalValues.reason?.trim()) {
            setModalError("Please enter a reason for restricting this account.");
            return;
        }

        const key = `${modal.type}-${modal.id}`;
        setActionLoading(key);
        setModalError("");

        try {
            if (modal.type === "ban") {
                await apiPost(`/admin-panel/users/${modal.id}/ban/`, {
                    banned_reason: modalValues.reason.trim(),
                });
            } else {
                await apiPost(`/admin-panel/users/${modal.id}/unban/`);
            }

            setModal(null);
            await loadUsers(users.length === 1 && page > 1 ? page - 1 : page);
        } catch (error: unknown) {
            setModalError(getErrorMessage(error, "The account action failed."));
        } finally {
            setActionLoading("");
        }
    }

    function resetFilters() {
        setSearch("");
        setRole("");
        setIsBanned("");
        setEmailVerified("");
        setPhoneVerified("");
        void loadUsers(1, DEFAULT_FILTERS);
    }

    function changePage(nextPage: number) {
        void loadUsers(nextPage);
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    const modalFields: AdminModalField[] =
        modal?.type === "ban"
            ? [
                {
                    key: "reason",
                    label: "Restriction reason",
                    type: "textarea",
                    placeholder: "Explain why this account is being restricted…",
                    helper: "This note is stored with the account for future review.",
                    required: true,
                },
            ]
            : [];

    return (
        <section>
            <AdminPageHeader
                eyebrow="Account administration"
                title="Users"
                description="Search registered accounts, review trust signals, and control access with clear account status information."
                action={<AdminRefreshButton onClick={() => void loadUsers()} loading={loading} />}
            />

            {!loading && !error && (
                <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                    <AdminStatCard label="Total users" value={totalCount.toLocaleString()} detail="Matching current filters" icon={faUsers} tone="blue" />
                    <AdminStatCard label="Email verified" value={totals?.email_verified.toLocaleString() ?? "—"} detail={totals ? "Matching current filters" : "Total unavailable"} icon={faEnvelope} tone="green" />
                    <AdminStatCard label="Phone verified" value={totals?.phone_verified.toLocaleString() ?? "—"} detail={totals ? "Matching current filters" : "Total unavailable"} icon={faPhone} tone="green" />
                    <AdminStatCard label="Banned" value={totals?.banned.toLocaleString() ?? "—"} detail={totals ? "Access restricted" : "Total unavailable"} icon={faBan} tone="red" />
                    <AdminStatCard label="Staff" value={totals?.staff.toLocaleString() ?? "—"} detail={totals ? "Admins and moderators" : "Total unavailable"} icon={faShieldHalved} tone="violet" />
                </div>
            )}

            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    void loadUsers(1);
                }}
                className="mb-6 rounded-[28px] bg-white p-5 shadow-sm ring-1 ring-slate-200/70"
            >
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
                    <label className="relative md:col-span-2">
                        <span className="sr-only">Search users</span>
                        <FontAwesomeIcon icon={faMagnifyingGlass} className="absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search name, phone, or email…"
                            className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm font-semibold outline-none focus:border-orange-400 focus:bg-white"
                        />
                    </label>
                    <select aria-label="Account role" value={role} onChange={(event) => setRole(event.target.value)} className="h-12 rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold outline-none focus:border-orange-400">
                        <option value="">All roles</option>
                        <option value="user">Users</option>
                        <option value="moderator">Moderators</option>
                        <option value="admin">Administrators</option>
                    </select>
                    <select aria-label="Email verification" value={emailVerified} onChange={(event) => setEmailVerified(event.target.value)} className="h-12 rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold outline-none focus:border-orange-400">
                        <option value="">Any email status</option>
                        <option value="true">Email verified</option>
                        <option value="false">Email not verified</option>
                    </select>
                    <select aria-label="Phone verification" value={phoneVerified} onChange={(event) => setPhoneVerified(event.target.value)} className="h-12 rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold outline-none focus:border-orange-400">
                        <option value="">Any phone status</option>
                        <option value="true">Phone verified</option>
                        <option value="false">Phone not verified</option>
                    </select>
                    <select aria-label="Access status" value={isBanned} onChange={(event) => setIsBanned(event.target.value)} className="h-12 rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold outline-none focus:border-orange-400">
                        <option value="">Any access status</option>
                        <option value="false">Active</option>
                        <option value="true">Banned</option>
                    </select>
                </div>

                <div className="mt-4 flex flex-wrap gap-3">
                    <button type="submit" className="rounded-2xl bg-orange-500 px-5 py-3 text-xs font-black text-white shadow-lg shadow-orange-100 hover:bg-orange-600">
                        Apply filters
                    </button>
                    <button type="button" onClick={resetFilters} className="inline-flex items-center gap-2 rounded-2xl bg-slate-100 px-5 py-3 text-xs font-black text-slate-700 hover:bg-slate-200">
                        <FontAwesomeIcon icon={faRotateLeft} className="h-3 w-3" />
                        Reset
                    </button>
                </div>
            </form>

            {loading ? (
                <AdminLoadingState label="Loading users" />
            ) : error ? (
                <AdminErrorState message={error} onRetry={() => void loadUsers()} />
            ) : users.length === 0 ? (
                <AdminEmptyState title="No users found" description="Try a broader search or clear the selected status filters." />
            ) : (
                <>
                    <div className="grid gap-3">
                        {users.map((user) => {
                        const name = getUserName(user);
                        const banned = Boolean(user?.is_banned);
                        const roleName = String(user?.role || "user");

                        return (
                            <article key={user.id} className="rounded-[24px] bg-white p-5 shadow-sm ring-1 ring-slate-200/70 sm:p-6">
                                <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
                                    <div className="flex min-w-0 flex-1 items-start gap-4">
                                        <UserAvatar
                                            user={user}
                                            name={name}
                                            className="h-13 w-13 rounded-2xl bg-slate-950 text-base text-white"
                                        />

                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className={`rounded-full px-3 py-1 text-[9px] font-black uppercase tracking-wider ${roleClass(roleName)}`}>
                                                    {roleName}
                                                </span>
                                                <ContactVerificationBadge channel="Email" contact={user.email} verified={user.email_verified} />
                                                <ContactVerificationBadge channel="Phone" contact={user.phone} verified={user.phone_verified} />
                                                <span className={`rounded-full px-3 py-1 text-[9px] font-black uppercase tracking-wider ${banned ? "bg-red-50 text-red-700" : "bg-blue-50 text-blue-700"}`}>
                                                    {banned ? "Banned" : "Active"}
                                                </span>
                                            </div>

                                            <h3 className="mt-2 truncate text-lg font-black tracking-tight text-slate-950">
                                                {name}
                                            </h3>

                                            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-slate-500">
                                                {user.phone && (
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <FontAwesomeIcon icon={faPhone} className="h-3 w-3 text-slate-300" />
                                                        {user.phone}
                                                    </span>
                                                )}
                                                {user.email && (
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <FontAwesomeIcon icon={faEnvelope} className="h-3 w-3 text-slate-300" />
                                                        {user.email}
                                                    </span>
                                                )}
                                                <span className="inline-flex items-center gap-1.5">
                                                    <FontAwesomeIcon icon={faCalendar} className="h-3 w-3 text-slate-300" />
                                                    Joined {formatDate(user.date_joined)}
                                                </span>
                                                <span className="font-bold text-slate-400">ID #{user.id}</span>
                                            </div>

                                            {user.banned_reason && (
                                                <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                                                    <span className="font-black">Reason:</span> {user.banned_reason}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="grid gap-2 lg:w-44">
                                        <Link
                                            href={`/admin/users/${user.id}`}
                                            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-950 px-4 py-3 text-xs font-black text-white hover:bg-orange-500"
                                        >
                                            <FontAwesomeIcon icon={faShieldHalved} className="h-3 w-3" />
                                            View & manage
                                        </Link>
                                        {banned ? (
                                            <button
                                                type="button"
                                                onClick={() => openUserModal("unban", user)}
                                                disabled={actionLoading === `unban-${user.id}`}
                                                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                                            >
                                                <FontAwesomeIcon icon={faCircleCheck} className="h-3 w-3" />
                                                {actionLoading === `unban-${user.id}` ? "Restoring…" : "Restore access"}
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => openUserModal("ban", user)}
                                                disabled={actionLoading === `ban-${user.id}`}
                                                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-red-50 px-4 py-3 text-xs font-black text-red-700 hover:bg-red-100 disabled:opacity-60"
                                            >
                                                <FontAwesomeIcon icon={faBan} className="h-3 w-3" />
                                                {actionLoading === `ban-${user.id}` ? "Restricting…" : "Ban user"}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </article>
                        );
                        })}
                    </div>
                    <PaginationControls
                        currentPage={page}
                        pageSize={PAGE_SIZE}
                        totalCount={totalCount}
                        itemLabel="users"
                        loading={loading}
                        onPageChange={changePage}
                    />
                </>
            )}

            {modal && (
                <AdminActionModal
                    title={
                        modal.type === "ban"
                            ? "Restrict this account?"
                            : "Restore account access?"
                    }
                    description={
                        modal.type === "ban"
                            ? `${modal.name} will no longer be able to use protected QOT features until an administrator restores access.`
                            : `${modal.name} will regain access to their QOT account immediately.`
                    }
                    confirmLabel={modal.type === "ban" ? "Ban user" : "Restore access"}
                    tone={modal.type === "ban" ? "red" : "green"}
                    fields={modalFields}
                    values={modalValues}
                    error={modalError}
                    loading={actionLoading === `${modal.type}-${modal.id}`}
                    onChange={(key, value) => {
                        setModalValues((current) => ({ ...current, [key]: value }));
                        setModalError("");
                    }}
                    onConfirm={confirmUserModal}
                    onClose={() => {
                        setModal(null);
                        setModalError("");
                    }}
                />
            )}
        </section>
    );
}
