import { useRootStore } from '@n8n/stores/useRootStore';
import { defineStore } from 'pinia';

import { useTypeUsage } from './useTypeUsage';
import { toTypeAccessSnapshot, usePolicyAccessState } from '../policy-access/policyAccessState';
import {
	fetchCredentialTypeUsage,
	fetchInstancePolicy,
	fetchInstanceAccess,
	fetchNodeTypeUsage,
	setInstanceTypeAccess,
	type InstancePolicy,
} from '../type-availability-policies.api';
import {
	INSTANCE_POLICY_STORE_ID,
	type RestrictedTypeKind,
} from '../type-availability-policies.constants';

export const useInstancePolicyStore = defineStore(INSTANCE_POLICY_STORE_ID, () => {
	const rootStore = useRootStore();

	// The instance source: the three `/instance` calls. The state itself does not know the scope.
	const state = usePolicyAccessState({
		readPolicy: async (kind): Promise<InstancePolicy<RestrictedTypeKind>> =>
			await fetchInstancePolicy(rootStore.restApiContext, kind),
		readAccess: async (kind) => {
			const { version, types } = await fetchInstanceAccess(rootStore.restApiContext, kind);
			return toTypeAccessSnapshot(version, types);
		},
		writeAccess: async (kind, changes, version) =>
			await setInstanceTypeAccess(rootStore.restApiContext, kind, {
				changes: [...changes],
				version,
			}),
	});

	// Held here and not in each tab, because an access dialog shows the usage of both kinds.
	const usage = {
		node: useTypeUsage(async () => await fetchNodeTypeUsage(rootStore.restApiContext)),
		credential: useTypeUsage(async () => await fetchCredentialTypeUsage(rootStore.restApiContext)),
	};

	const loadUsage = async (kind: RestrictedTypeKind) => await usage[kind].load();

	/** Reads the usage counts of each kind that has none yet, for example after a failed read. */
	async function loadMissingUsage(kinds: readonly RestrictedTypeKind[]): Promise<void> {
		await Promise.all(
			kinds.filter((kind) => !usage[kind].isLoaded()).map(async (kind) => await loadUsage(kind)),
		);
	}

	const usageOf = (kind: RestrictedTypeKind, typeName: string) => usage[kind].usageOf(typeName);

	return {
		policies: state.policies,
		loadStates: state.loadStates,
		notEditable: state.notEditable,
		typeAccess: state.typeAccess,
		accessLoading: state.accessLoading,
		load: state.load,
		loadAccess: state.loadAccess,
		loadUsage,
		loadMissingUsage,
		usageOf,
		setAccess: state.setAccess,
	};
});
