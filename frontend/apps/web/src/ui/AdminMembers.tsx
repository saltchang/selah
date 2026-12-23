import { useLingui } from "@lingui/react";
import type { MemberAdministration } from "@selah/core/application/member";
import type { Member, MemberStatus } from "@selah/core/domain/member";
import { Avatar } from "@selah/ui/Avatar";
import { Badge, type BadgeProps } from "@selah/ui/Badge";
import { Banner } from "@selah/ui/Banner";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { DataTable, type DataTableColumn } from "@selah/ui/DataTable";
import { Users } from "@selah/ui/icons";
import { Link } from "@selah/ui/Link";
import { ManageLayout } from "@selah/ui/ManageLayout";
import { ToastRegion } from "@selah/ui/Toast";
import { Logo } from "@selah/ui-domain/Logo";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Message } from "./errors";
import { Invitations, invitationsKey, type CopyText } from "./Invitations";
import { InviteMember } from "./InviteMember";
import { PagedSection } from "./PagedSection";
import { PageTitle } from "./PageTitle";
import { loaded } from "./queries";
import { ResetMfa, useMfaReset } from "./ResetMfa";
import { roleNames } from "./roles";

export interface AdminActions {
  readonly members: MemberAdministration;
  readonly copy: CopyText;
}

const membersKey = ["members"];

const messages = {
  area: /*i18n*/ { id: "admin.title", message: "Administration" },
  menu: /*i18n*/ { id: "admin.menu", message: "Menu" },
  back: /*i18n*/ { id: "admin.back", message: "Back to selah" },
  title: /*i18n*/ { id: "admin.members.title", message: "Church members" },
  list: /*i18n*/ { id: "admin.members.list", message: "Members" },
  loading: /*i18n*/ {
    id: "admin.members.loading",
    message: "Loading members…",
  },
  empty: /*i18n*/ { id: "admin.members.empty", message: "No members yet." },
  name: /*i18n*/ { id: "identity.invitation.name", message: "Name" },
  noName: /*i18n*/ { id: "admin.members.noName", message: "No name yet" },
  email: /*i18n*/ { id: "identity.email", message: "Email" },
  role: /*i18n*/ { id: "admin.members.role", message: "Role" },
  status: /*i18n*/ { id: "admin.members.status", message: "Status" },
  actions: /*i18n*/ { id: "admin.members.actions", message: "Actions" },
  noMfa: /*i18n*/ {
    id: "admin.members.noMfa",
    message:
      "This deployment does not require MFA, so administrators and editors can sign in with only a password. The operator turns it on again with auth.require_mfa.",
  },
};

const statuses: Record<
  MemberStatus,
  Readonly<{ label: Message; tone: BadgeProps["tone"] }>
> = {
  pending: {
    label: /*i18n*/ {
      id: "admin.members.status.pending",
      message: "Waiting for approval",
    },
    tone: "gold",
  },
  active: {
    label: /*i18n*/ { id: "admin.members.status.active", message: "Active" },
    tone: "success",
  },
  suspended: {
    label: /*i18n*/ {
      id: "admin.members.status.suspended",
      message: "Suspended",
    },
    tone: "danger",
  },
};

/** The administrator with `ownId` has no action on their own row. */
function useColumns(
  ownId: string | undefined,
  onResetMfa: (member: Member) => void,
): readonly DataTableColumn<Member>[] {
  const { _ } = useLingui();
  return [
    {
      id: "name",
      name: _(messages.name),
      isRowHeader: true,
      cell: ({ displayName, email }) => {
        const name = displayName ?? _(messages.noName);
        return (
          <span className="flex items-center gap-3 wrap-anywhere">
            <span aria-hidden>
              <Avatar name={displayName ?? email ?? name} size="sm" />
            </span>
            {name}
          </span>
        );
      },
    },
    {
      id: "email",
      name: _(messages.email),
      cell: ({ email }) => <span className="wrap-anywhere">{email ?? ""}</span>,
    },
    {
      id: "role",
      name: _(messages.role),
      cell: ({ role }) => (
        <span className="whitespace-nowrap">{_(roleNames[role])}</span>
      ),
    },
    {
      id: "status",
      name: _(messages.status),
      cell: ({ status }) => (
        <Badge tone={statuses[status].tone}>{_(statuses[status].label)}</Badge>
      ),
    },
    {
      id: "actions",
      name: _(messages.actions),
      cell: (member) =>
        ownId === undefined || member.id === ownId ? null : (
          <ResetMfa member={member} onReset={onResetMfa} />
        ),
    },
  ];
}

/** The signed-in member, and a list of members that waits for them because its actions depend on them. */
function useMembers({ currentMember, members }: MemberAdministration) {
  const queryClient = useQueryClient();
  const currentMemberQuery = queryOptions({
    queryKey: ["current-member"],
    queryFn: () => loaded(currentMember()),
  });
  const { data: current } = useQuery(currentMemberQuery);
  const loadMembers: typeof members = async (cursor) => {
    const [page] = await Promise.all([
      members(cursor),
      queryClient.ensureQueryData(currentMemberQuery),
    ]);
    return page;
  };
  return { current, loadMembers };
}

/** The members' page of the administration area, which only an administrator can open. */
export default function AdminMembers({ members, copy }: AdminActions) {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const { current, loadMembers } = useMembers(members);
  const refresh = (queryKey: readonly string[]) =>
    void queryClient.invalidateQueries({ queryKey });
  const mfaReset = useMfaReset(members.resetMfa, () => refresh(membersKey));
  const columns = useColumns(current?.id, mfaReset.reset);

  return (
    <ManageLayout
      navigationLabel={_(messages.area)}
      menuLabel={_(messages.menu)}
      items={[
        {
          id: "members",
          label: _(messages.title),
          href: "/admin/members",
          icon: Users,
        },
      ]}
      currentId="members"
      railHeader={<Logo />}
      railFooter={
        <Link variant="plain" href="/">
          {_(messages.back)}
        </Link>
      }
      header={
        <Breadcrumbs>
          <Breadcrumb>{_(messages.area)}</Breadcrumb>
          <Breadcrumb>{_(messages.title)}</Breadcrumb>
        </Breadcrumbs>
      }
    >
      <div className="flex flex-col gap-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <PageTitle>{_(messages.title)}</PageTitle>
          <InviteMember
            invite={members.invite}
            onInvited={() => refresh(invitationsKey)}
          />
        </div>
        {current?.requiresMfa === false && (
          <Banner tone="warning">{_(messages.noMfa)}</Banner>
        )}
        {mfaReset.status}
        <PagedSection
          title={messages.list}
          loading={messages.loading}
          empty={messages.empty}
          queryKey={membersKey}
          load={loadMembers}
        >
          {(items) => (
            <DataTable
              aria-label={_(messages.list)}
              columns={columns}
              rows={items}
            />
          )}
        </PagedSection>
        <Invitations
          administration={members}
          copy={copy}
          onChanged={() => refresh(invitationsKey)}
        />
      </div>
      <ToastRegion />
    </ManageLayout>
  );
}
