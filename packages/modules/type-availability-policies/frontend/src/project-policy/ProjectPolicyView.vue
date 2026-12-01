<script setup lang="ts">
import { useDocumentTitle } from '@n8n/composables/useDocumentTitle';
import {
	N8nBadge,
	N8nSegmentControl,
	N8nSettingsLayout,
	N8nSettingsPageHeader,
} from '@n8n/design-system';
import { useI18n } from '@n8n/i18n';
import { createReusableTemplate } from '@vueuse/core';
import { computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import ProjectTypesTab from './ProjectTypesTab.vue';
import { useProjectPolicyStore } from './project-policy.store';
import { usePolicyAdminAccess } from '../composables/usePolicyAdminAccess';
import { useProjectPolicies } from '../composables/useProjectPolicies';
import { usePolicyAccess } from '../policy-access/usePolicyAccess';
import {
	POLICIES_LANDING_VIEW,
	POLICY_KINDS,
	POLICY_TAB_LABEL_KEY,
	type RestrictedTypeKind,
} from '../type-availability-policies.constants';

const i18n = useI18n();
const route = useRoute();
const router = useRouter();
const documentTitle = useDocumentTitle();
const { manageableKinds, entryRouteName } = usePolicyAdminAccess();
const { projects, load: loadProjects } = useProjectPolicies();
const store = useProjectPolicyStore();
const { load: loadPolicy } = usePolicyAccess(store, POLICY_KINDS);
// The tabs sit in the table's toolbar, so the tab with the table renders them there.
const [DefineTabs, ReuseTabs] = createReusableTemplate();

const projectId = computed(() => {
	const { teamProjectId } = route.params;
	return typeof teamProjectId === 'string' ? teamProjectId : '';
});

const project = computed(() =>
	projects.value?.find((candidate) => candidate.projectId === projectId.value),
);

const title = computed(() =>
	project.value
		? i18n.baseText('typeAvailabilityPolicies.projectPolicy.title', {
				interpolate: { name: project.value.name },
			})
		: '',
);

watch(title, (value) => {
	if (value) documentTitle.set(value);
});

const tabOptions = computed(() =>
	manageableKinds.value.map((kind) => ({
		value: kind,
		label: i18n.baseText(POLICY_TAB_LABEL_KEY[kind]),
	})),
);

// The tab lives in the query so that a link can open the Credentials tab directly.
const activeTab = computed<RestrictedTypeKind | undefined>({
	get: () => {
		const requested = route.query.tab;
		return manageableKinds.value.find((kind) => kind === requested) ?? manageableKinds.value[0];
	},
	set: (tab) => {
		void router.replace({ query: { ...route.query, tab } });
	},
});

function onBack() {
	void router.push({ name: POLICIES_LANDING_VIEW });
}

// A link to a project that the list does not have goes back to the list. A watcher stops with the
// page, so a list that arrives after the admin left does not navigate again.
watch(
	() => projects.value !== null && !project.value,
	(unknown) => {
		if (unknown) onBack();
	},
);

function openProject() {
	store.open(projectId.value);
	void loadPolicy();
}

// The route reuses this page for another project, so a new id opens that project.
watch(projectId, () => {
	if (entryRouteName.value === POLICIES_LANDING_VIEW) openProject();
});

onMounted(() => {
	// The route opens for either policy scope. A project policy covers both kinds.
	if (entryRouteName.value !== POLICIES_LANDING_VIEW) {
		void router.replace({ name: entryRouteName.value });
		return;
	}

	openProject();
	void loadProjects();
});
</script>

<template>
	<N8nSettingsLayout
		show-back
		:back-label="i18n.baseText('typeAvailabilityPolicies.instancePolicy.back')"
		:class="$style.layout"
		data-test-id="project-policy-view"
		@back="onBack"
	>
		<N8nSettingsPageHeader
			v-if="project"
			:title="title"
			:description="i18n.baseText('typeAvailabilityPolicies.projectPolicy.description')"
		>
			<template #titleTrailing>
				<N8nBadge
					v-if="store.followsInstance"
					variant="subtle"
					data-test-id="project-policy-follows-instance"
				>
					{{ i18n.baseText('typeAvailabilityPolicies.projectPolicy.followsInstance') }}
				</N8nBadge>
			</template>
		</N8nSettingsPageHeader>
		<template v-if="activeTab">
			<DefineTabs>
				<N8nSegmentControl
					v-model="activeTab"
					:options="tabOptions"
					size="xlarge"
					data-test-id="project-policy-tabs"
				/>
			</DefineTabs>
			<!-- A tab of another kind is another instance, so it starts with its own state. -->
			<ProjectTypesTab :key="activeTab" :kind="activeTab">
				<template #toolbar-start>
					<ReuseTabs />
				</template>
			</ProjectTypesTab>
		</template>
	</N8nSettingsLayout>
</template>

<style lang="scss" module>
@use '../settings-subpage';

.layout.layout {
	@include settings-subpage.full-width;
}

.layout {
	@include settings-subpage.layout;
}
</style>
