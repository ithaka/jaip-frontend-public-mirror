<script setup lang="ts">
import { RequestStatus } from '@/interfaces/RequestStatus'
import { useUserStore } from '@/stores/user'
import { useCoreStore } from '@/stores/core'
import { useSearchStore } from '@/stores/search'
import { storeToRefs } from 'pinia'
import { ref, computed } from 'vue'
import type { Discipline } from '@/interfaces/Discipline'
import type { BulkHistory } from '@/interfaces/MediaRecord'
import type { PropType } from 'vue'
import { isGloballyApproved, makeGrammaticalList } from '@/utils/helpers'
import GroupSelector from '@/components/account/GroupSelector.vue'
import type { Group, GroupSelection } from '@/interfaces/Group'
import type { Journal } from '@/interfaces/Journal'
import { useLogger } from '@/composables/logging/useLogger'
import ModalSheet from '@/components/popups/ModalSheet.vue'

const props = defineProps({
  tooltipId: {
    type: String,
    default: 'tooltip',
  },
  placement: {
    type: String,
    default: 'top',
  },
  icon: {
    type: String,
    default: 'checkmark-inverse',
  },
  text: {
    type: String,
    default: 'Articles in this subject are generally approved automatically.',
  },
  color: {
    type: Boolean,
    default: true,
  },
  disc: {
    type: Object as PropType<Discipline> | PropType<Journal>,
    default: () => ({}),
  },
})
const coreStore = useCoreStore()
const searchStore = useSearchStore()
const userStore = useUserStore()
const { entityName, featureDetails, groupMap, selectedGroups } = storeToRefs(userStore)

const { disciplineList } = storeToRefs(searchStore)

const { handleWithLog, logs } = useLogger()

const getInitialBulkApprovalState = (approval: BulkHistory[]) => {
  return approval
    .filter((hist: BulkHistory) => {
      return hist.status.toLowerCase() === RequestStatus.Approved || isGloballyApproved(hist.status)
    })
    .map((hist: BulkHistory) => {
      return hist.groupID
    })
}
const updateKey = ref(0)
const showBulkApprovalModal = ref(false)
const hasInteractedWithGroupSelector = ref(false)
const isSubmitting = ref(false)
const itemId = ref('code' in props.disc ? props.disc.code : props.disc.headid)
const label = ref('code' in props.disc ? props.disc.label : props.disc.headTitle.title)

// We only want to show groups where the user has the ability to undo bulk approvals and that are currently bulk approved.
const possibleBulkUndoGroups = computed(() =>
  getInitialBulkApprovalState(props.disc.bulk_approval || []).filter((group: number) =>
    featureDetails.value['undo_bulk_approve']?.groups.includes(group),
  ),
)
const selectorGroupOptions = computed(() =>
  possibleBulkUndoGroups.value.reduce((arr, id: number) => {
    const group = groupMap.value.get(id)
    if (group) {
      arr.push(group)
    }
    return arr
  }, [] as Group[]),
)
selectedGroups.value['undo_bulk_approve'] =
  possibleBulkUndoGroups.value.length > 1 ? [] : possibleBulkUndoGroups.value
const selectedBulkUndoGroups = computed<number[]>(
  () => selectedGroups.value['undo_bulk_approve'] || [],
)
const globalApprovalGroups = computed(() =>
  (props.disc.bulk_approval || [])
    .filter((history) => isGloballyApproved(history.status))
    .map((history) => history.groupID),
)
const selectedGlobalUndoGroups = computed(() =>
  selectedBulkUndoGroups.value.filter((group) => globalApprovalGroups.value.includes(group)),
)
const selectedItemUndoGroups = computed(() =>
  selectedBulkUndoGroups.value.filter((group) => !globalApprovalGroups.value.includes(group)),
)
const handleGroupSelection = (event: GroupSelection) => {
  hasInteractedWithGroupSelector.value = true
  selectedGroups.value['undo_bulk_approve'] = event.groups
}

const openBulkUndoModal = () => {
  if (!isSubmitting.value && featureDetails.value['undo_bulk_approve']?.enabled) {
    hasInteractedWithGroupSelector.value = false
    selectedGroups.value['undo_bulk_approve'] =
      possibleBulkUndoGroups.value.length > 1 ? [] : possibleBulkUndoGroups.value
    showBulkApprovalModal.value = true
  }
}
const closeBulkUndoModal = () => {
  showBulkApprovalModal.value = false
  updateKey.value++
}
const emit = defineEmits(['render'])

const submitBulkUndo = async () => {
  if (isSubmitting.value || !selectedBulkUndoGroups.value.length) return

  const args = {
    code: itemId.value,
  }
  const globalGroups = [...selectedGlobalUndoGroups.value]
  const itemGroups = [...selectedItemUndoGroups.value]

  isSubmitting.value = true
  closeBulkUndoModal()
  coreStore.isSpinning = true

  try {
    const undoRequests: { type: 'global' | 'item'; request: Promise<unknown> }[] = []
    if (globalGroups.length) {
      undoRequests.push({
        type: 'global',
        request: coreStore.$api.approvals.globalUndo({ group_ids: globalGroups }),
      })
    }
    if (itemGroups.length) {
      undoRequests.push({
        type: 'item',
        request: coreStore.$api.approvals.bulkUndo({ ...args, groups: itemGroups }),
      })
    }
    const results = await Promise.allSettled(undoRequests.map(({ request }) => request))
    const succeeded = results.some((result) => result.status === 'fulfilled')
    const failedRequest = undoRequests.find((_, index) => results[index]?.status === 'rejected')

    if (!succeeded) {
      coreStore.toast('Oops! There was an error and the change was not submitted.', 'error')
      return
    }

    if (failedRequest) {
      const failedGlobal = failedRequest.type === 'global'
      const failedGroups = failedGlobal ? globalGroups : itemGroups
      const names = makeGrammaticalList(
        failedGroups.map((group) => groupMap.value.get(group)?.name || ''),
      )
      const approval = failedGlobal ? 'all subjects and journals' : label.value
      coreStore.toast(
        `Oops! Some changes were submitted, but approval for ${approval} at ${names} could not be removed.`,
        'error',
      )
    } else {
      coreStore.toast('Your change has been submitted.', 'success')
    }

    try {
      const resp = await coreStore.$api.disciplines()
      disciplineList.value = resp.data as Discipline[]
      await searchStore.getJournals()
      coreStore.isSpinning = true
      await searchStore.doSearch('', false)
      emit('render')
    } catch {
      coreStore.toast(
        'Oops! There was an error refreshing your data. Please refresh your browser.',
        'error',
      )
    }
  } catch {
    const msg = 'There was an error and the change was not submitted.'
    coreStore.toast(`Oops! ${msg}`, 'error')
  } finally {
    coreStore.isSpinning = false
    isSubmitting.value = false
  }
}

const { openBulkUndoModalLog, closeBulkUndoModalLog, submitBulkUndoLog } = logs.getBulkUndoLogs({
  groups: selectedBulkUndoGroups,
  itemid: itemId.value,
})
</script>
<template>
  <div class="bulk-approval-icon">
    <div class="bulk-approval-icon__trigger">
      <pep-pharos-icon
        :data-tooltip-id="tooltipId"
        :name="icon"
        :aria-describedby="tooltipId"
        :a11y-title="'Approved Discipline'"
        class="bulk-approval-icon__icon"
        :class="{ 'bulk-approval-icon__icon--colored': color }"
        role="button"
        tabindex="0"
        @click.prevent.stop="handleWithLog(openBulkUndoModalLog, openBulkUndoModal)"
        @keydown.enter.prevent.stop="handleWithLog(openBulkUndoModalLog, openBulkUndoModal)"
        @keydown.space.prevent.stop="handleWithLog(openBulkUndoModalLog, openBulkUndoModal)"
      />
      <pep-pharos-tooltip
        :id="tooltipId"
        class="bulk-approval-icon__tooltip"
        :placement="placement"
      >
        <span class="bulk-approval-icon__tooltip-text">{{ text }}</span>
      </pep-pharos-tooltip>
    </div>
    <div class="bulk-approval-icon__modal-container">
      <Teleport to="body">
        <ModalSheet
          v-if="featureDetails['undo_bulk_approve']?.enabled"
          :id="`bulk-${itemId}`"
          :key="updateKey"
          class="bulk-approval-icon__modal"
          :header="'Remove approval'"
          :open="showBulkApprovalModal"
          :has-close="true"
          @close="handleWithLog(closeBulkUndoModalLog, closeBulkUndoModal)"
        >
          <div class="bulk-approval-icon__description">
            <div
              v-if="possibleBulkUndoGroups.length > 1"
              class="bulk-approval-icon__group-selection"
            >
              <span> Select a group to remove approval of subjects and journals.</span>
              <GroupSelector
                class="bulk-approval-icon__group-selector"
                :groups="selectorGroupOptions"
                :feature-name="`undo_bulk_approve`"
                multiple
                @change="handleGroupSelection"
              />
              <span
                v-if="hasInteractedWithGroupSelector && !selectedBulkUndoGroups.length"
                class="bulk-approval-icon__error"
                >Please select at least one group to remove approval.</span
              >
            </div>
            <span
              v-if="selectedGlobalUndoGroups.length"
              class="bulk-approval-icon__global-undo-text"
              :class="{
                'bulk-approval-icon__global-undo-text--spaced': selectedItemUndoGroups.length,
              }"
            >
              All subjects and journals will no longer be automatically available at
              {{
                makeGrammaticalList(
                  selectedGlobalUndoGroups.map((group) => groupMap.get(group)?.name || ''),
                )
              }}. Any individual subject or journal approvals you made previously will remain.
            </span>
            <span v-if="selectedItemUndoGroups.length" class="bulk-approval-icon__bulk-undo-text"
              >All materials in {{ label }} will no longer be automatically available at
              {{
                makeGrammaticalList(
                  selectedItemUndoGroups.map(
                    (group: number) => (groupMap.get(group) || {}).name || '',
                  ),
                )
              }}. The record will show that {{ entityName }} removed approval.
            </span>
          </div>
          <div slot="footer" class="bulk-approval-icon__actions">
            <pep-pharos-button
              class="bulk-approval-icon__cancel-button"
              variant="secondary"
              @click.prevent.stop="handleWithLog(closeBulkUndoModalLog, closeBulkUndoModal)"
            >
              Cancel
            </pep-pharos-button>
            <pep-pharos-button
              class="bulk-approval-icon__submit-button"
              :disabled="
                !selectedGroups['undo_bulk_approve'] || !selectedGroups['undo_bulk_approve'].length
              "
              @click.prevent.stop="handleWithLog(submitBulkUndoLog, submitBulkUndo)"
            >
              Confirm and remove
            </pep-pharos-button>
          </div>
        </ModalSheet>
      </Teleport>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.bulk-approval-icon {
  &__tooltip {
    z-index: 10000;
  }

  &__icon {
    &--colored {
      fill: var(--pharos-color-jstor-red);
    }
  }

  &__description {
    margin-top: var(--pharos-spacing-three-quarters-x);
    margin-bottom: var(--pharos-spacing-three-quarters-x);
  }

  &__global-undo-text {
    &--spaced {
      display: block;
      margin-bottom: var(--pharos-spacing-one-half-x);
    }
  }

  &__error {
    color: var(--pharos-color-living-coral-53);
    margin-top: var(--pharos-spacing-one-half-x);
  }

  &__group-selection {
    margin-bottom: var(--pharos-spacing-one-half-x);
  }

  &__actions {
    display: grid;
    grid-template-columns: repeat(2, max-content);
    justify-content: end;
    gap: var(--pharos-spacing-1-x);
  }
}
</style>
