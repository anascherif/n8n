<script setup lang="ts">
import { useI18n } from '@n8n/i18n';
import { computed, onMounted, useTemplateRef } from 'vue';

import { useInstancePolicy } from './useInstancePolicy';
import { useInstanceTypeAccess } from './useInstanceTypeAccess';
import TypeAccessTable, { type TypeAccessTableRow } from '../policy-access/TypeAccessTable.vue';
import { useTypeDecorations } from '../policy-access/useTypeDecorations';

const emit = defineEmits<{ open: [name: string] }>();

const i18n = useI18n();
const instancePolicy = useInstancePolicy();
const { types, loading, changeAccess, selection, bulkBusy, bulkChange } =
	useInstanceTypeAccess('node');
const { ready, decorationOf, load: loadDecorations } = useTypeDecorations('node');

// Empty until the summaries load, so that the rows do not show type names first. An unknown type
// shows its name, as the Credential types tab does.
const rows = computed<TypeAccessTableRow[]>(() =>
	ready.value
		? types.value.map((type) => ({
				...type,
				...decorationOf(type.name),
				usage: instancePolicy.usageOf('node', type.name),
			}))
		: [],
);

onMounted(async () => {
	await Promise.all([loadDecorations(), instancePolicy.loadUsage('node')]);
});

const table = useTemplateRef<InstanceType<typeof TypeAccessTable>>('table');

defineExpose({ returnFocus: (name: string | undefined) => table.value?.returnFocus(name) });
</script>

<template>
	<TypeAccessTable
		ref="table"
		v-model:selection="selection"
		:rows="rows"
		:bulk-busy="bulkBusy"
		:loading="loading || !ready"
		:search-placeholder="i18n.baseText('typeAvailabilityPolicies.instancePolicy.table.search.node')"
		:no-match-text="i18n.baseText('typeAvailabilityPolicies.instancePolicy.table.noMatch.node')"
		data-test-id="node-types-tab"
		@change="changeAccess"
		@bulk-change="bulkChange"
		@open="(name) => emit('open', name)"
	>
		<template #toolbar-start>
			<slot name="toolbar-start" />
		</template>
	</TypeAccessTable>
</template>
