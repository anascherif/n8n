import type { ProjectTypeAccess, ProjectTypeAccessResponse } from '@n8n/api-types';
import { createComponentRenderer } from '@n8n/frontend-test-utils';
import { ResponseError } from '@n8n/rest-api-client';
import { useRBACStore } from '@n8n/stores/rbac.store';
import { useSettingsStore } from '@n8n/stores/settings.store';
import { createTestingPinia } from '@pinia/testing';
import userEvent from '@testing-library/user-event';
import { fireEvent, waitFor, within } from '@testing-library/vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ProjectPolicyView from './ProjectPolicyView.vue';
import { mockProjectPolicy } from '../__tests__/mocks';
import { findPopupItem, OPTION, popupLabels } from '../__tests__/popups';
import { accessFilter, policyTableCells } from '../__tests__/table';
import type {
	CredentialTypeSummary,
	InstancePolicy,
	NodeTypeSummary,
} from '../type-availability-policies.api';
import {
	INSTANCE_POLICY_VIEW,
	POLICIES_LANDING_VIEW,
	type RestrictedTypeKind,
} from '../type-availability-policies.constants';
import { useTypeAvailabilityPoliciesStore } from '../type-availability-policies.store';

const mocks = vi.hoisted(() => ({
	push: vi.fn(),
	replace: vi.fn(),
	route: { params: { teamProjectId: 'security' }, query: {} as Record<string, string> },
	fetchProjectPolicies: vi.fn(),
	fetchProjectPolicy: vi.fn(),
	fetchProjectAccess: vi.fn(),
	setProjectTypeAccess: vi.fn(),
	fetchNodeTypeSummaries: vi.fn(),
	fetchCredentialTypeSummaries: vi.fn(),
	showError: vi.fn(),
	showMessage: vi.fn(),
}));

vi.mock('vue-router', () => ({
	useRoute: () => mocks.route,
	useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
}));

vi.mock('../type-availability-policies.api', () => mocks);

vi.mock('@n8n/composables/useToast', () => ({
	useToast: () => ({ showError: mocks.showError, showMessage: mocks.showMessage }),
}));

const SLACK = 'n8n-nodes-base.slack';
const SLACK_TRIGGER = 'n8n-nodes-base.slackTrigger';
const TELEGRAM = 'n8n-nodes-base.telegram';
const SLACK_API = 'slackApi';
const NOTION_API = 'notionApi';

const LOCKED_TOOLTIP = 'Restricted by the instance policy. Only an instance admin can change it.';

const nodeSummary = (displayName: string): NodeTypeSummary => ({ displayName, hidden: false });

const DENY_SLACK: InstancePolicy<'node'>['rules'][number] = {
	id: 'deny-slack',
	selector: { kind: 'name', value: SLACK },
	action: 'deny',
};

const policy = (
	version: number,
	rules: InstancePolicy<'node'>['rules'] = [],
): InstancePolicy<'node'> => ({ scopeId: 'scope-1', rules, defaultAction: 'allow', version });

const type = (
	name: string,
	access: ProjectTypeAccess['access'],
	scope: ProjectTypeAccess['scope'],
): ProjectTypeAccess => ({
	name,
	access,
	scope,
	matchedRuleId: scope === 'project' && access === 'deny' ? 'deny-slack' : null,
	optInAvailable: false,
});

const access = (projectVersion: number, types: ProjectTypeAccess[]): ProjectTypeAccessResponse => ({
	instanceVersion: 1,
	projectVersion,
	types,
});

const NODE_TYPES = [
	type(SLACK, 'allow', 'instance'),
	type(SLACK_TRIGGER, 'allow', 'instance'),
	type(TELEGRAM, 'deny', 'instance'),
];

const CREDENTIAL_TYPES = [
	type(SLACK_API, 'allow', 'instance'),
	type(NOTION_API, 'deny', 'instance'),
];

const renderView = createComponentRenderer(ProjectPolicyView);

function renderWithScopes(scopes: Array<'nodeTypePolicy:manage' | 'credentialTypePolicy:manage'>) {
	const pinia = createTestingPinia({ stubActions: false });
	useSettingsStore().isModuleActive = vi.fn(() => true);
	useRBACStore().setGlobalScopes(scopes);
	vi.spyOn(useTypeAvailabilityPoliciesStore(), 'reload').mockResolvedValue();
	return renderView({ pinia });
}

const renderPage = () => renderWithScopes(['nodeTypePolicy:manage', 'credentialTypePolicy:manage']);

const { accessCell, setByCell, pickAccess } = policyTableCells(SLACK);

const setByOf = (getByTestId: (id: string) => HTMLElement, name: string) =>
	setByCell(getByTestId, name).textContent?.trim();

describe('ProjectPolicyView', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.route.query = {};
		mocks.fetchProjectPolicies.mockResolvedValue({
			projects: [
				mockProjectPolicy({ projectId: 'security', name: 'Security Engineering', hasPolicy: true }),
			],
		});
		mocks.fetchProjectPolicy.mockResolvedValue(policy(1));
		mocks.fetchProjectAccess.mockImplementation(
			async (_context: unknown, kind: RestrictedTypeKind) =>
				access(1, kind === 'node' ? NODE_TYPES : CREDENTIAL_TYPES),
		);
		mocks.fetchNodeTypeSummaries.mockResolvedValue(
			new Map([
				[SLACK, nodeSummary('Slack')],
				[SLACK_TRIGGER, nodeSummary('Slack Trigger')],
				[TELEGRAM, nodeSummary('Telegram')],
			]),
		);
		mocks.fetchCredentialTypeSummaries.mockResolvedValue(
			new Map<string, CredentialTypeSummary>([
				[SLACK_API, { displayName: 'Slack API' }],
				[NOTION_API, { displayName: 'Notion API' }],
			]),
		);
	});

	it('names the page after the project from a direct link', async () => {
		const { findByText } = renderPage();

		expect(await findByText('Security Engineering policy')).toBeInTheDocument();
		expect(
			await findByText(
				'Starts from the instance policy. Restrict nodes and credentials for this project.',
			),
		).toBeInTheDocument();
	});

	it('goes back to the landing page', async () => {
		const { getByText } = renderPage();

		await fireEvent.click(getByText('Node and credential policies'));

		expect(mocks.push).toHaveBeenCalledWith({ name: POLICIES_LANDING_VIEW });
	});

	it('goes back to the landing page for a project that the list does not have', async () => {
		mocks.route.params = { teamProjectId: 'unknown' };

		renderPage();

		await waitFor(() => expect(mocks.push).toHaveBeenCalledWith({ name: POLICIES_LANDING_VIEW }));
		mocks.route.params = { teamProjectId: 'security' };
	});

	it.each(['nodeTypePolicy:manage', 'credentialTypePolicy:manage'] as const)(
		'redirects a user with only %s to the instance policy page',
		(scope) => {
			renderWithScopes([scope]);

			expect(mocks.replace).toHaveBeenCalledWith({ name: INSTANCE_POLICY_VIEW });
			expect(mocks.fetchProjectPolicies).not.toHaveBeenCalled();
		},
	);

	describe('Nodes tab', () => {
		it('lists each node type with its access and who sets it', async () => {
			const { findByText, getByTestId } = renderPage();
			await findByText('Slack');

			expect(accessCell(getByTestId, SLACK)).toHaveTextContent('Allowed');
			expect(setByOf(getByTestId, SLACK)).toBe('Instance');
			expect(accessCell(getByTestId, TELEGRAM)).toHaveTextContent('Restricted');
			expect(setByOf(getByTestId, TELEGRAM)).toBe('Locked by instance');
			// The project page has no bulk, usage or type dialog yet.
			expect(document.querySelector('[data-test-id="instance-policy-select-all"]')).toBeNull();
			expect(document.body).not.toHaveTextContent('Active workflows');
		});

		it('restricts a type, and shows it as set by this project', async () => {
			// The read that follows the save returns the new state, and no read before it does.
			let saved = false;
			mocks.setProjectTypeAccess.mockImplementation(async () => {
				saved = true;
				return { ...policy(2, [DENY_SLACK]), warnings: [] };
			});
			mocks.fetchProjectAccess.mockImplementation(
				async (_context: unknown, kind: RestrictedTypeKind) => {
					if (kind === 'credential') return access(1, CREDENTIAL_TYPES);
					return saved
						? access(2, [
								type(SLACK, 'deny', 'project'),
								type(SLACK_TRIGGER, 'allow', 'instance'),
								type(TELEGRAM, 'deny', 'instance'),
							])
						: access(1, NODE_TYPES);
				},
			);
			const { findByText, getByTestId } = renderPage();
			await findByText('Slack');

			await pickAccess(getByTestId, 'Restricted', SLACK);

			await waitFor(() =>
				expect(mocks.setProjectTypeAccess).toHaveBeenCalledWith(
					expect.anything(),
					'node',
					'security',
					{ changes: [{ type: SLACK, access: 'deny' }], version: 1 },
				),
			);
			await waitFor(() => expect(setByOf(getByTestId, SLACK)).toBe('This project'));
			expect(accessCell(getByTestId, SLACK)).toHaveTextContent('Restricted');
			// The trigger is another type, so the rule on Slack does not change it.
			expect(setByOf(getByTestId, SLACK_TRIGGER)).toBe('Instance');
		});

		it('allows a type again by removing the rule of the project', async () => {
			mocks.fetchProjectAccess.mockImplementation(
				async (_context: unknown, kind: RestrictedTypeKind) =>
					access(
						3,
						kind === 'node'
							? [type(SLACK, 'deny', 'project'), type(SLACK_TRIGGER, 'allow', 'instance')]
							: CREDENTIAL_TYPES,
					),
			);
			mocks.fetchProjectPolicy.mockResolvedValue(policy(3, [DENY_SLACK]));
			mocks.setProjectTypeAccess.mockResolvedValue({ ...policy(4), warnings: [] });
			const { findByText, getByTestId } = renderPage();
			await findByText('Slack');
			expect(setByOf(getByTestId, SLACK)).toBe('This project');

			await pickAccess(getByTestId, 'Allowed', SLACK);

			await waitFor(() =>
				expect(mocks.setProjectTypeAccess).toHaveBeenCalledWith(
					expect.anything(),
					'node',
					'security',
					{ changes: [{ type: SLACK, access: 'inherit' }], version: 3 },
				),
			);
		});

		it('locks a type that the instance restricts, and tells why', async () => {
			const { findByText, getByTestId } = renderPage();
			await findByText('Telegram');

			const cell = accessCell(getByTestId, TELEGRAM);
			expect(within(cell).queryByRole('button')).not.toBeInTheDocument();

			// The cell is the trigger of the tooltip, and a keyboard user can focus it.
			expect(cell).toHaveAttribute('tabindex', '0');
			cell.dispatchEvent(
				new PointerEvent('pointermove', {
					bubbles: true,
					pointerType: 'mouse',
					clientX: 1,
					clientY: 1,
				}),
			);

			// Reka also renders a hidden copy for screen readers, so more than one element has the text.
			expect(await within(document.body).findAllByText(LOCKED_TOOLTIP)).not.toHaveLength(0);
			expect(cell).toHaveAttribute('aria-describedby');
		});

		it('lists the filters by who sets the access', async () => {
			const { findByText, getByRole, getByTestId } = renderPage();
			await findByText('Slack');

			await userEvent.click(accessFilter(getByRole));

			await waitFor(() =>
				expect(popupLabels(OPTION)).toEqual([
					'All (3)',
					'Allowed (2)',
					'Restricted (1)',
					'Set by this project (0)',
					'Locked by instance (1)',
				]),
			);

			await userEvent.click(await findPopupItem(OPTION, 'Locked by instance (1)'));

			await waitFor(() =>
				expect(getByTestId('instance-policy-table')).toHaveTextContent('Telegram'),
			);
			expect(getByTestId('instance-policy-table')).not.toHaveTextContent('Slack Trigger');
		});

		it('shows the badge until the first rule, and then hides it', async () => {
			mocks.setProjectTypeAccess.mockResolvedValue({
				...policy(2, [DENY_SLACK]),
				warnings: [],
			});
			const { findByText, getByTestId, queryByTestId } = renderPage();
			await findByText('Slack');
			await waitFor(() =>
				expect(queryByTestId('project-policy-follows-instance')).toHaveTextContent(
					'Follows the instance policy',
				),
			);

			await pickAccess(getByTestId, 'Restricted', SLACK);

			await waitFor(() =>
				expect(queryByTestId('project-policy-follows-instance')).not.toBeInTheDocument(),
			);
		});

		it('does not show the badge when the project policy has a rule', async () => {
			mocks.fetchProjectPolicy.mockResolvedValue(policy(3, [DENY_SLACK]));

			const { findByText, queryByTestId } = renderPage();
			await findByText('Slack');

			expect(queryByTestId('project-policy-follows-instance')).not.toBeInTheDocument();
		});

		it('says that the policy changed, and loads it again, when another admin changed it', async () => {
			mocks.setProjectTypeAccess.mockRejectedValue(
				new ResponseError('stale', { httpStatusCode: 409 }),
			);
			mocks.fetchProjectPolicy.mockResolvedValueOnce(policy(1)).mockResolvedValue(policy(5));
			mocks.fetchProjectAccess
				.mockResolvedValueOnce(access(1, NODE_TYPES))
				.mockResolvedValueOnce(access(1, CREDENTIAL_TYPES))
				.mockResolvedValue(
					access(5, [type(SLACK_TRIGGER, 'deny', 'project'), type(SLACK, 'allow', 'instance')]),
				);
			const { findByText, getByTestId } = renderPage();
			await findByText('Slack');

			await pickAccess(getByTestId, 'Restricted', SLACK);

			await waitFor(() =>
				expect(mocks.showMessage).toHaveBeenCalledWith(
					expect.objectContaining({ title: 'The policy changed' }),
				),
			);
			await waitFor(() =>
				expect(accessCell(getByTestId, SLACK_TRIGGER)).toHaveTextContent('Restricted'),
			);
			// The change did not apply, so Slack keeps its access.
			expect(accessCell(getByTestId, SLACK)).toHaveTextContent('Allowed');
			expect(mocks.setProjectTypeAccess).toHaveBeenCalledTimes(1);
		});
	});

	describe('Credentials tab', () => {
		beforeEach(() => {
			mocks.route.query = { tab: 'credential' };
		});

		it('lists the credential types with the same columns and Set by values', async () => {
			const { findByText, getByTestId, getByRole } = renderPage();
			await findByText('Slack API');

			expect(accessCell(getByTestId, SLACK_API)).toHaveTextContent('Allowed');
			expect(setByOf(getByTestId, SLACK_API)).toBe('Instance');
			expect(accessCell(getByTestId, NOTION_API)).toHaveTextContent('Restricted');
			expect(setByOf(getByTestId, NOTION_API)).toBe('Locked by instance');

			await userEvent.click(accessFilter(getByRole));
			await waitFor(() =>
				expect(popupLabels(OPTION)).toEqual([
					'All (2)',
					'Allowed (1)',
					'Restricted (1)',
					'Set by this project (0)',
					'Locked by instance (1)',
				]),
			);
		});

		it('restricts a credential type in the project', async () => {
			mocks.setProjectTypeAccess.mockResolvedValue({
				...policy(2),
				warnings: [],
			});
			const { findByText, getByTestId } = renderPage();
			await findByText('Slack API');

			await pickAccess(getByTestId, 'Restricted', SLACK_API);

			await waitFor(() =>
				expect(mocks.setProjectTypeAccess).toHaveBeenCalledWith(
					expect.anything(),
					'credential',
					'security',
					{ changes: [{ type: SLACK_API, access: 'deny' }], version: 1 },
				),
			);
		});
	});

	it('opens the Credentials tab from the tabs', async () => {
		const { findByText, getByRole } = renderPage();
		await findByText('Slack');

		await userEvent.click(getByRole('radio', { name: 'Credentials' }));

		expect(mocks.replace).toHaveBeenCalledWith({ query: { tab: 'credential' } });
	});
});
