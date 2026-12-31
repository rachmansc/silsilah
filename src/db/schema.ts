import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const familyTrees = pgTable(
  'family_trees',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').default('').notNull(),
    visibility: text('visibility').default('private').notNull(), // private | members | public_limited
    shareToken: text('share_token').unique(),
    shareExpiresAt: timestamp('share_expires_at'),
    archivedAt: timestamp('archived_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_family_trees_owner').on(table.ownerId)],
);

export const familyTreeMembers = pgTable(
  'family_tree_members',
  {
    id: serial('id').primaryKey(),
    familyTreeId: integer('family_tree_id')
      .references(() => familyTrees.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    invitedEmail: text('invited_email'),
    role: text('role').default('viewer').notNull(), // owner | admin | editor | viewer
    status: text('status').default('active').notNull(), // invited | active | revoked
    inviteToken: text('invite_token').unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    joinedAt: timestamp('joined_at'),
  },
  (table) => [
    index('idx_tree_members_tree').on(table.familyTreeId),
    index('idx_tree_members_user').on(table.userId),
  ],
);

export const familyMembers = pgTable(
  'family_members',
  {
    id: serial('id').primaryKey(),
    familyTreeId: integer('family_tree_id')
      .references(() => familyTrees.id, { onDelete: 'cascade' })
      .notNull(),
    fullName: text('full_name').notNull(),
    nickname: text('nickname').default('').notNull(),
    gender: text('gender').default('').notNull(), // male | female | other | ''
    birthDate: text('birth_date').default('').notNull(), // YYYY-MM-DD or YYYY or ''
    birthDateIsEstimated: boolean('birth_date_is_estimated').default(false).notNull(),
    deathDate: text('death_date').default('').notNull(),
    deathDateIsEstimated: boolean('death_date_is_estimated').default(false).notNull(),
    isLiving: boolean('is_living').default(true).notNull(),
    birthPlace: text('birth_place').default('').notNull(),
    residence: text('residence').default('').notNull(),
    occupation: text('occupation').default('').notNull(),
    education: text('education').default('').notNull(),
    biography: text('biography').default('').notNull(),
    profilePhotoUrl: text('profile_photo_url').default('').notNull(),
    privacyLevel: text('privacy_level').default('family').notNull(), // public | family | private
    dataStatus: text('data_status').default('confirmed').notNull(), // confirmed | estimated | unknown
    branchName: text('branch_name').default('').notNull(),
    notes: text('notes').default('').notNull(),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    archivedAt: timestamp('archived_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_family_members_tree').on(table.familyTreeId),
    index('idx_family_members_name').on(table.fullName),
  ],
);

export const familyRelationships = pgTable(
  'family_relationships',
  {
    id: serial('id').primaryKey(),
    familyTreeId: integer('family_tree_id')
      .references(() => familyTrees.id, { onDelete: 'cascade' })
      .notNull(),
    fromMemberId: integer('from_member_id')
      .references(() => familyMembers.id, { onDelete: 'cascade' })
      .notNull(),
    toMemberId: integer('to_member_id')
      .references(() => familyMembers.id, { onDelete: 'cascade' })
      .notNull(),
    relationshipType: text('relationship_type').notNull(), // parent_child | partner
    subtype: text('subtype').default('biological').notNull(), // biological | adoptive | step | guardian | married | divorced | other
    startDate: text('start_date').default('').notNull(),
    endDate: text('end_date').default('').notNull(),
    verificationSource: text('verification_source').default('').notNull(),
    notes: text('notes').default('').notNull(),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_rel_tree').on(table.familyTreeId),
    index('idx_rel_from').on(table.fromMemberId),
    index('idx_rel_to').on(table.toMemberId),
  ],
);

export const familyStories = pgTable(
  'family_stories',
  {
    id: serial('id').primaryKey(),
    familyTreeId: integer('family_tree_id')
      .references(() => familyTrees.id, { onDelete: 'cascade' })
      .notNull(),
    memberId: integer('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    content: text('content').default('').notNull(),
    eventDate: text('event_date').default('').notNull(),
    mediaUrl: text('media_url').default('').notNull(),
    mediaCaption: text('media_caption').default('').notNull(),
    mediaType: text('media_type').default('story').notNull(), // story | photo | document
    privacyLevel: text('privacy_level').default('family').notNull(),
    isHighlighted: boolean('is_highlighted').default(false).notNull(),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_stories_tree').on(table.familyTreeId)],
);

export const arisanGroups = pgTable(
  'arisan_groups',
  {
    id: serial('id').primaryKey(),
    familyTreeId: integer('family_tree_id').references(() => familyTrees.id, {
      onDelete: 'set null',
    }),
    ownerId: integer('owner_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').default('').notNull(),
    contributionAmount: integer('contribution_amount').notNull(),
    currency: text('currency').default('IDR').notNull(),
    frequency: text('frequency').default('monthly').notNull(), // monthly | biweekly | weekly
    dueDay: integer('due_day').default(10).notNull(),
    penaltyEnabled: boolean('penalty_enabled').default(false).notNull(),
    penaltyAmount: integer('penalty_amount').default(0).notNull(),
    drawMethod: text('draw_method').default('lottery').notNull(), // lottery | sequence | consensus | manual
    rules: text('rules').default('').notNull(),
    status: text('status').default('active').notNull(), // active | archived
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_arisan_owner').on(table.ownerId),
    index('idx_arisan_tree').on(table.familyTreeId),
  ],
);

export const arisanMembers = pgTable(
  'arisan_members',
  {
    id: serial('id').primaryKey(),
    groupId: integer('group_id')
      .references(() => arisanGroups.id, { onDelete: 'cascade' })
      .notNull(),
    familyMemberId: integer('family_member_id').references(() => familyMembers.id, {
      onDelete: 'set null',
    }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    displayName: text('display_name').notNull(),
    contactNote: text('contact_note').default('').notNull(),
    role: text('role').default('anggota').notNull(), // ketua | bendahara | anggota
    sequenceNumber: integer('sequence_number').default(1).notNull(),
    status: text('status').default('active').notNull(), // active | inactive
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [index('idx_arisan_members_group').on(table.groupId)],
);

export const arisanPeriods = pgTable(
  'arisan_periods',
  {
    id: serial('id').primaryKey(),
    groupId: integer('group_id')
      .references(() => arisanGroups.id, { onDelete: 'cascade' })
      .notNull(),
    periodNumber: integer('period_number').notNull(),
    title: text('title').notNull(),
    dueDate: text('due_date').notNull(), // YYYY-MM-DD
    meetingDate: text('meeting_date').default('').notNull(),
    contributionAmount: integer('contribution_amount').notNull(),
    status: text('status').default('open').notNull(), // open | closed
    winnerMemberId: integer('winner_member_id').references(() => arisanMembers.id, {
      onDelete: 'set null',
    }),
    payoutAmount: integer('payout_amount').default(0).notNull(),
    drawMethodUsed: text('draw_method_used').default('').notNull(),
    drawExecutedBy: text('draw_executed_by').default('').notNull(),
    drawExecutedAt: timestamp('draw_executed_at'),
    drawNotes: text('draw_notes').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_arisan_periods_group').on(table.groupId)],
);

export const arisanPayments = pgTable(
  'arisan_payments',
  {
    id: serial('id').primaryKey(),
    groupId: integer('group_id')
      .references(() => arisanGroups.id, { onDelete: 'cascade' })
      .notNull(),
    periodId: integer('period_id')
      .references(() => arisanPeriods.id, { onDelete: 'cascade' })
      .notNull(),
    arisanMemberId: integer('arisan_member_id')
      .references(() => arisanMembers.id, { onDelete: 'cascade' })
      .notNull(),
    amount: integer('amount').notNull(),
    penaltyPaid: integer('penalty_paid').default(0).notNull(),
    paidAt: text('paid_at').notNull(), // YYYY-MM-DD
    method: text('method').default('transfer').notNull(), // transfer | tunai | ewallet
    status: text('status').default('paid').notNull(), // paid | partial | unpaid | late
    isOverpayment: boolean('is_overpayment').default(false).notNull(),
    proofUrl: text('proof_url').default('').notNull(),
    notes: text('notes').default('').notNull(),
    verifiedBy: text('verified_by').default('').notNull(),
    isReversed: boolean('is_reversed').default(false).notNull(),
    reversalReason: text('reversal_reason').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_arisan_payments_group').on(table.groupId),
    index('idx_arisan_payments_period').on(table.periodId),
  ],
);

export const arisanCashTransactions = pgTable(
  'arisan_cash_transactions',
  {
    id: serial('id').primaryKey(),
    groupId: integer('group_id')
      .references(() => arisanGroups.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // income | expense | adjustment
    category: text('category').notNull(),
    amount: integer('amount').notNull(), // signed positive for income, negative or positive depending on adjustment; expense stored positive and subtracted in ledger
    signedDelta: integer('signed_delta').notNull(),
    transactionDate: text('transaction_date').notNull(), // YYYY-MM-DD
    description: text('description').default('').notNull(),
    referencePaymentId: integer('reference_payment_id').references(() => arisanPayments.id, {
      onDelete: 'set null',
    }),
    recordedBy: text('recorded_by').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_arisan_cash_group').on(table.groupId)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    familyTreeId: integer('family_tree_id').references(() => familyTrees.id, {
      onDelete: 'cascade',
    }),
    arisanGroupId: integer('arisan_group_id').references(() => arisanGroups.id, {
      onDelete: 'cascade',
    }),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorName: text('actor_name').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').default('').notNull(),
    summary: text('summary').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_tree').on(table.familyTreeId),
    index('idx_audit_arisan').on(table.arisanGroupId),
  ],
);
