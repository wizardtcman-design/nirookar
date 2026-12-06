/**
 * سرویس کلاینت شکایات و داوری — بیلد 025.
 * همه فراخوانی‌ها به API Routes واقعی؛ خطاها صادقانه propagate می‌شوند.
 */

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "same-origin",
  });
  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
  if (!response.ok || !data || data.ok === false) {
    const message = data && typeof data.error === "string" ? data.error : "خطای ارتباط با سرور. دوباره تلاش کنید.";
    throw new Error(message);
  }
  return data;
}

/* ─────────── انواع خروجی ─────────── */

export interface MyComplaintItem {
  id: string;
  orderId: string;
  orderNumber: string | null;
  orderType: "SERVICE" | "PRODUCT";
  type: string;
  typeFa: string;
  legacyObjectionType: string;
  priority: string;
  priorityFa: string;
  status: string;
  statusFa: string;
  subject: string;
  description: string | null;
  openedByRole: string | null;
  createdAt: string;
  slaDueAt: string | null;
  escalated: boolean;
  closedAt: string | null;
  resolutionType: string | null;
  resolutionNote: string | null;
  refundAmount: number | null;
  penaltyAmount: number | null;
  hasMessages: boolean;
  slaOverdue: boolean;
}

export interface ComplaintMessageItem {
  id: string;
  senderUserId: string;
  senderRole: string;
  senderName: string | null;
  body: string;
  attachmentUrl: string | null;
  isInternal: boolean;
  createdAt: string;
}

export interface ComplaintTimelineItem {
  id: string;
  action: string;
  actorName: string | null;
  actorRole: string | null;
  createdAt: string;
}

export interface ComplaintDetailData {
  ok: true;
  complaint: {
    id: string;
    orderId: string;
    orderNumber: string | null;
    orderType: "SERVICE" | "PRODUCT";
    type: string;
    priority: string;
    status: string;
    subject: string;
    description: string | null;
    openedByRole: string | null;
    createdAt: string;
    slaDueAt: string | null;
    escalatedAt: string | null;
    closedAt: string | null;
    resolvedAt: string | null;
    resolutionType: string | null;
    resolutionNote: string | null;
    refundAmount: number | null;
    penaltyAmount: number | null;
    penaltyPoints: number | null;
    firstResponseAt: string | null;
    slaOverdue: boolean;
    pendingResolution?: { resolutionType: string; refundAmount: number; penaltyAmount: number; submittedByAdminName: string } | null;
    secondApproved?: boolean;
  };
  messages: ComplaintMessageItem[];
  timeline: ComplaintTimelineItem[];
}

/* ─────────── کاربر ─────────── */

export async function openComplaint(input: {
  orderId: string;
  type: string;
  priority?: string;
  subject: string;
  description: string;
}): Promise<{ ok: true; complaintId: string }> {
  return requestJson("/api/complaints", { method: "POST", body: JSON.stringify(input) });
}

export async function fetchMyComplaints(): Promise<{ ok: true; complaintsEnabled: boolean; complaints: MyComplaintItem[] }> {
  return requestJson("/api/complaints/me");
}

export async function fetchComplaintDetail(id: string): Promise<ComplaintDetailData> {
  return requestJson(`/api/complaints/${id}`);
}

export async function sendComplaintMessage(complaintId: string, body: string): Promise<{ ok: true; messageId: string }> {
  return requestJson(`/api/complaints/${complaintId}/messages`, { method: "POST", body: JSON.stringify({ body }) });
}

export async function sendComplaintAttachment(
  complaintId: string,
  attachmentUrl: string,
  caption?: string,
): Promise<{ ok: true; messageId: string }> {
  return requestJson(`/api/complaints/${complaintId}/attachments`, {
    method: "POST",
    body: JSON.stringify({ attachmentUrl, caption }),
  });
}

/* ─────────── ادمین ─────────── */

export interface AdminComplaintRow {
  id: string;
  orderId: string;
  orderNumber: string | null;
  orderType: "SERVICE" | "PRODUCT";
  customerName: string | null;
  againstName: string | null;
  type: string;
  typeFa: string;
  priority: string;
  priorityFa: string;
  status: string;
  statusFa: string;
  subject: string;
  description: string | null;
  openedByRole: string | null;
  createdAt: string;
  slaDueAt: string | null;
  escalatedAt: string | null;
  closedAt: string | null;
  resolutionType: string | null;
  refundAmount: number | null;
  penaltyAmount: number | null;
  assignedAdminName: string | null;
  messageCount: number;
  firstResponseAt: string | null;
  slaOverdue: boolean;
  slaRemainingHours: number | null;
}

export async function fetchAdminComplaints(params?: {
  status?: string;
  type?: string;
  priority?: string;
  page?: number;
}): Promise<{ ok: true; total: number; page: number; pageSize: number; escalatedInSweep: number; complaints: AdminComplaintRow[] }> {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.type) query.set("type", params.type);
  if (params?.priority) query.set("priority", params.priority);
  if (params?.page) query.set("page", String(params.page));
  return requestJson(`/api/admin/complaints?${query.toString()}`);
}

export async function adminChangeComplaintStatus(
  complaintId: string,
  status: string,
  note?: string,
): Promise<{ ok: true }> {
  return requestJson(`/api/admin/complaints/${complaintId}`, { method: "PATCH", body: JSON.stringify({ status, note }) });
}

export async function adminResolveComplaint(
  complaintId: string,
  input: {
    resolutionType: string;
    refundAmount?: number;
    penaltyAmount?: number;
    penaltyPoints?: number;
    resolutionNotes: string;
    approveSecond?: boolean;
  },
): Promise<{ ok: true; requiresSecondApproval?: boolean; pending?: boolean; messageFa?: string; financial?: { refundedToCustomer: number; fromEscrow: number; fromCounterpartyWallet: number; penaltyCharged: number; penaltyShortfall: number } }> {
  return requestJson(`/api/admin/complaints/${complaintId}/resolve`, { method: "POST", body: JSON.stringify(input) });
}

export async function adminAssignComplaint(complaintId: string, assignedAdminId: string | null): Promise<{ ok: true }> {
  return requestJson(`/api/admin/complaints/${complaintId}/assign`, {
    method: "POST",
    body: JSON.stringify({ assignedAdminId }),
  });
}

export async function adminAddInternalNote(complaintId: string, body: string): Promise<{ ok: true }> {
  return requestJson(`/api/admin/complaints/${complaintId}/internal-note`, { method: "POST", body: JSON.stringify({ body }) });
}
