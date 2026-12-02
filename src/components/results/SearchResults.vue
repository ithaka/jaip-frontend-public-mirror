<script setup lang="ts">
import { RequestStatus } from '@/interfaces/RequestStatus'
import { useUserStore } from '@/stores/user'
import { useCoreStore } from '@/stores/core'
import { useSearchStore } from '@/stores/search'
import { storeToRefs } from 'pinia'
import { ref, computed, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import GroupSelector from '@/components/account/GroupSelector.vue'
import SearchResult from '@/components/results/SearchResult.vue'
import { makeGrammaticalList, changeRoute } from '@/utils/helpers'
import { defaultLocaleDateString } from '@/utils/dates'

import type InputFileEvent from '@/interfaces/Events/InputEvent'
import type { Discipline } from '@/interfaces/Discipline'
import type { Journal } from '@/interfaces/Journal'
import type { AxiosResponse } from 'axios'
import type { Group, GroupSelection } from '@/interfaces/Group'
import type { SearchResponse } from '@/interfaces/SearchResponse'
import SkipToDestination from '../SkipToDestination.vue'
import { useLogger } from '@/composables/logging/useLogger'
import ModalSheet from '@/components/popups/ModalSheet.vue'

const props = defineProps({
  requestsPage: {
    type: Boolean,
    default: false,
  },
})

const userStore = useUserStore()
const { groupMap, featureDetails, selectedGroups, isAuthenticatedAdmin, canViewRestrictedList } =
  storeToRefs(userStore)

const searchStore = useSearchStore()
const {
  searchResults,
  searchTotal,
  sort,
  limit,
  pageNo,
  pubYearStart,
  pubYearEnd,
  searching,
  searchTerms,
  secondarySearchResults,
  secondarySearchTotal,
  secondarySearching,
  secondaryLimit,
  secondaryPageNo,
  selectedDisciplines,
  disciplineList,
  allDisciplinesSelected,
  selectedJournals,
  selectedJournalIDs,
  statusStartDate,
  statusEndDate,
  lastSearchTerms,
  reviewStatus,
  selectedContentTypes,
  pseudoDisciplines,
  restrictedListLastUpdated,
  secondarySearchResp,
} = storeToRefs(searchStore)

const coreStore = useCoreStore()
const { reqs } = storeToRefs(coreStore)

const getResultsCountLabel = (count: number) => {
  if (count === 0) {
    return 'No results found'
  }
  if (count === 1) {
    return '1 result'
  }
  return `${count.toLocaleString()} results`
}

const showRequestsModal = ref(false)
const requestsUpdateKey = ref(0)
const openRequestsModal = () => {
  requestsUpdateKey.value++
  showRequestsModal.value = true
}

const sortOptions = computed(() => {
  const options = [
    {
      label: 'Newest',
      value: 'new',
    },
    {
      label: 'Oldest',
      value: 'old',
    },
  ]
  if (!props.requestsPage && searchTerms.value) {
    options.unshift({
      label: 'Relevance',
      value: 'rel',
    })
  }
  return options
})

const handleSortOrder = (val: string) => {
  sort.value = val
  searchStore.doSearch(reviewStatus.value, false)
}

const studentNotes = ref('')
const maxNoteLength = 3000
const invalidNotes = computed(() => studentNotes.value.length > maxNoteLength)
const formattedRequests = computed(() => {
  return reqs.value.map((req: string) => JSON.parse(req)['_id'])
})
const submitRequests = async () => {
  if (invalidNotes.value || !reqs.value.length) {
    return
  }
  const args = {
    comments: studentNotes.value,
    dois: formattedRequests.value,
  }

  try {
    await coreStore.$api.approvals.request(args)
    coreStore.saveReqs([])
    const msg =
      args.dois.length > 1 ? `Your requests have been submitted` : `Your request has been submitted`
    await searchStore.doSearch('', false)
    coreStore.toast(msg, 'success')
  } catch {
    const msg = `There was a server error and your ${
      args.dois.length ? 'requests were' : 'request was'
    } not submitted.`
    coreStore.toast(`Oops! ${msg}`, 'error')
  }
}

const statusQuery = computed(() => {
  const params = new URLSearchParams(location.search || '')
  return params.get('statusq') || undefined
})
const resultsArea = useTemplateRef('results-area')

const focusToTop = () => {
  const active = document.activeElement as HTMLElement
  active?.blur()

  resultsArea.value?.focus({ preventScroll: true })
  resultsArea.value?.scrollIntoView({
    behavior: 'smooth',
  })
}

const router = useRouter()
const changePage = (page: number) => {
  changeRoute(router, {
    emit,
    path: router.currentRoute.value.path || '/search',
    term: searchTerms.value,
    page,
    groups: props.requestsPage ? selectedGroups.value['status_search'] : undefined,
    statusQuery: statusQuery.value,
    status: props.requestsPage ? reviewStatus.value || undefined : undefined,
  })
  focusToTop()
}
const changeSecondaryPage = (page: number) => {
  secondaryPageNo.value = page
  searchStore.doSearch(RequestStatus.Denied, true)
}

const selectorApproveGroupOptions = ref(
  featureDetails.value['approve_requests']?.groups.reduce((arr, id: number) => {
    const group = groupMap.value.get(id)
    if (group) {
      arr.push(group)
    }
    return arr
  }, [] as Group[]) || [],
)
const selectorApproveGroupOptionIDs = computed(() => {
  return selectorApproveGroupOptions.value.map((group: Group) => group.id)
})

const selectorBulkApproveGroupOptions = ref(
  featureDetails.value['bulk_approve']?.groups.reduce((arr, id: number) => {
    const group = groupMap.value.get(id)
    if (group) {
      arr.push(group)
    }
    return arr
  }, [] as Group[]) || [],
)
const selectorBulkApproveGroupOptionIDs = computed(() => {
  return selectorBulkApproveGroupOptions.value?.map((group: Group) => group.id) || ([] as number[])
})
selectedGroups.value['bulk_approve'] = selectorBulkApproveGroupOptionIDs.value
selectedGroups.value['approve_requests'] = selectorApproveGroupOptionIDs.value

const handleGroupSelection = (event: GroupSelection, action: string) => {
  // const hasGroup = selectedGroups.value['approve_requests'].includes(event.target)
  // const hasAny = event.groups.length
  selectedGroups.value[action] = event.groups
}

const emit = defineEmits(['close'])
const hasOriginalDates = ref(
  pubYearStart.value === 1665 && pubYearEnd.value === new Date().getFullYear(),
)
const showApproveAllButton = computed(() => {
  return (
    isAuthenticatedAdmin.value &&
    featureDetails.value['bulk_approve']?.groups.length &&
    searchTotal.value > 0 &&
    hasOriginalDates.value &&
    !lastSearchTerms.value &&
    !props.requestsPage &&
    !selectedContentTypes.value.filter((type: string) => !pseudoDisciplines.value.includes(type))
      .length
  )
})

const approveAllUpdateKey = ref(0)
const showApproveAllModal = ref(false)
const openApproveAllModal = () => {
  statusStartDate.value = new Date('2022-01-01')
  statusEndDate.value = new Date(new Date().setUTCHours(23, 59, 59, 999))
  if (!(selectedGroups.value['status_search'] || []).length) {
    selectedGroups.value['status_search'] = featureDetails.value['bulk_approve']?.groups || []
  }

  // Our database cannot filter statuses by content type, disciplines, or journals. In order to
  // make the list of previously denied articles behave predictably, we can only show that list
  // if none of those filters are applied.
  if (
    selectedContentTypes.value.length ||
    selectedDisciplines.value.length ||
    selectedJournalIDs.value.length
  ) {
    secondarySearchResp.value = {} as SearchResponse
  } else {
    // If no filters are applied, we can show all the previously denied articles.
    searchStore.doSearch(RequestStatus.Denied, true)
  }

  approveAllUpdateKey.value++
  showApproveAllModal.value = true
}
const closeApproveAllModal = () => {
  showApproveAllModal.value = false
  approveAllUpdateKey.value++
}
const submitApproveAll = async () => {
  const disciplines = selectedDisciplines.value.length
    ? selectedDisciplines.value
    : selectedJournalIDs.value.length
      ? []
      : disciplineList.value.map((disc: Discipline) => disc.code)
  const args = {
    groups: selectedGroups.value['bulk_approve'] || [],
    journals: selectedJournalIDs.value,
    disciplines: disciplines,
    documents: bulkApproveReversals.value,
  }
  let globalApprovalSubmitted = false
  try {
    if (
      allDisciplinesSelected.value ||
      (!selectedDisciplines.value.length && !selectedJournalIDs.value.length)
    ) {
      await coreStore.$api.approvals.global({ group_ids: args.groups })
      globalApprovalSubmitted = true
      if (args.documents.length) {
        await coreStore.$api.approvals.bulk({
          groups: args.groups,
          disciplines: [],
          journals: [],
          documents: args.documents,
        })
      }
    } else {
      await coreStore.$api.approvals.bulk(args)
    }
    const msg = 'Your approval has been submitted.'
    coreStore.toast(msg, 'success')
    coreStore.$api.log({
      eventtype: 'pep_bulk_approval_submitted',
      event_description: 'user submitted bulk approval',
      groups: args.groups,
      journals: args.journals,
      disciplines: args.disciplines,
      dois: args.documents,
    })
  } catch (err: unknown) {
    console.error(err)
    const msg = globalApprovalSubmitted
      ? 'All subjects were approved, but the selected previously denied articles could not be approved.'
      : 'There was an error and your approval was not submitted.'
    coreStore.toast(`Oops! ${msg}`, 'error')
  } finally {
    closeApproveAllModal()
  }

  const resp: AxiosResponse = await coreStore.$api.disciplines()
  disciplineList.value = resp.data
  searchStore.getJournals()
  searchStore.doSearch('', false)
}
const bulkApproveReversals = ref([] as string[])
const handleBulkApproveReversals = (e: InputFileEvent) => {
  if (!e.target.checked) {
    bulkApproveReversals.value.push(e.target.value)
  } else {
    bulkApproveReversals.value = bulkApproveReversals.value.filter((id) => id !== e.target.value)
  }
}

const journalFilterDescription = computed(() => {
  if (selectedJournals.value.length > 3) {
    return `${selectedJournals.value.length} journals`
  } else if (selectedJournals.value.length === 0) {
    return 'all journals'
  } else {
    return makeGrammaticalList(selectedJournals.value.map((j: Journal) => j.headTitle.title))
  }
})
const disciplineFilterDescription = computed(() => {
  if (
    selectedDisciplines.value.length === disciplineList.value.length ||
    selectedDisciplines.value.length === 0
  )
    return 'all subjects'
  const discLabel = selectedDisciplines.value.map(
    (disc: string) =>
      (disciplineList.value.find((d: Discipline) => d.code === disc) || {}).label || '',
  )
  return makeGrammaticalList(discLabel)
})

const pageLimit = ref(props.requestsPage ? secondaryLimit.value : limit.value)

const showDownloadButton = computed(() => {
  return (
    props.requestsPage &&
    reviewStatus.value === RequestStatus.Restricted &&
    searchTotal.value > 0 &&
    !secondarySearching.value &&
    canViewRestrictedList.value
  )
})

const { handleWithLog, logs } = useLogger()
const { openBulkApprovalModalLog, closeBulkApprovalModalLog, submitBulkApprovalLog } =
  logs.getBulkApprovalLogs({
    disciplines: selectedDisciplines,
    journals: selectedJournalIDs,
    groups: selectorBulkApproveGroupOptionIDs,
    dois: bulkApproveReversals,
  })
const { submitRequestLog } = logs.getRequestLogs({ dois: formattedRequests.value })

// Search help route. Shared between openSearchHelp and the navigation log so the
// logged destination always matches the actual route.
const searchHelpRouteName = 'help'
const searchHelpTab = 'how-to-use-jstor'
const searchHelpDestination = `/${searchHelpRouteName}/${searchHelpTab}`
const { searchHelpLinkClickLog } = logs.getSearchResultsNavigationLogs({
  destination: searchHelpDestination,
})

const openSearchHelp = async () => {
  await router.push({
    name: searchHelpRouteName,
    params: { tab: searchHelpTab },
    query: router.currentRoute.value.query,
  })
}
</script>
<template>
  <div
    id="results"
    ref="results-area"
    class="search-results-area"
    tabindex="-1"
    role="region"
    :aria-label="`search results page ${pageNo}`"
  >
    <SkipToDestination v-if="!requestsPage" target="filters">
      This is search results. Skip to search filters.
    </SkipToDestination>
    <div class="my-5 pt-5 search-results" :class="{ 'request-results': requestsPage }">
      <div
        class="search-results-header results-list mx-0"
        :class="{ 'search-results-header-margins': !requestsPage }"
      >
        <div v-if="!searching && !secondarySearching">
          <pep-pharos-heading no-margin preset="3--bold" :level="2">
            {{ getResultsCountLabel(searchTotal) }}
          </pep-pharos-heading>
          <div v-if="!searchTotal && !requestsPage" class="search-suggestions">
            Try these suggestions:
            <ul class="search-suggestions__list">
              <li>Check your spelling</li>
              <li>Clear your search filters</li>
              <li>
                See
                <pep-pharos-link
                  @click.prevent="handleWithLog(searchHelpLinkClickLog, openSearchHelp)"
                >
                  Search help
                </pep-pharos-link>
              </li>
            </ul>
          </div>
        </div>
        <div v-if="reqs.length" class="justify-self-end">
          <pep-pharos-button
            id="requests-button"
            icon-left="view-list"
            data-modal-id="requests-modal"
            size="large"
            @click="openRequestsModal"
          >
            {{ reqs.length > 1 ? `Your Requests (${reqs.length} items)` : 'Your Request' }}
          </pep-pharos-button>
          <Teleport to="body">
            <pep-pharos-modal
              id="requests-modal"
              :key="requestsUpdateKey"
              :header="
                reqs.length > 1
                  ? `Your reading requests (${reqs.length} items)`
                  : 'Your reading request'
              "
              :open="showRequestsModal"
            >
              <p slot="description">Enter your information to submit your reading requests.</p>

              <div class="modal-search-results">
                <ul>
                  <!-- Search Result for Student Requests -->
                  <li v-for="(article, index) in reqs" :key="`request_${index}`" class="pt-4">
                    <SearchResult
                      :doc="JSON.parse(article)"
                      :hide-details="true"
                      button-name="Remove"
                    />
                  </li>
                </ul>
              </div>
              <pep-pharos-textarea
                :rows="4"
                :value="studentNotes"
                :invalidated="invalidNotes"
                :message="invalidNotes ? 'Please leave a shorter note.' : ''"
                placeholder="Your institution may require specific information in order to process your request. If you're uncertain, ask an administrator for more information."
                @input="studentNotes = $event.target.value"
              >
                <div slot="label">
                  <p>Notes</p>
                </div>
              </pep-pharos-textarea>
              <pep-pharos-button
                slot="footer"
                @click.prevent.stop="
                  handleWithLog(submitRequestLog(formattedRequests.value), submitRequests)
                "
              >
                Submit
              </pep-pharos-button>
            </pep-pharos-modal>
          </Teleport>
        </div>
        <div v-else-if="showApproveAllButton" class="justify-self-end sm-justify-self-start">
          <pep-pharos-button
            icon-left="checkmark-inverse"
            data-modal-id="approve-all-modal"
            @click="handleWithLog(openBulkApprovalModalLog, openApproveAllModal)"
          >
            Approve All
          </pep-pharos-button>
          <ModalSheet
            id="approve-all"
            :key="approveAllUpdateKey"
            :header="`Approve material`"
            :open="showApproveAllModal"
            :has-close="true"
            size="large"
            @close="handleWithLog(closeBulkApprovalModalLog, () => (showApproveAllModal = false))"
          >
            <p slot="description" class="mb-3">
              <span
                >This will add all material in {{ disciplineFilterDescription }} from
                {{ journalFilterDescription }}.</span
              >
              <span v-if="secondarySearchTotal && secondarySearchResults.length"
                >&nbsp;This includes articles that were previously denied.</span
              >
            </p>
            <pep-pharos-loading-spinner v-if="secondarySearching" />
            <div v-else>
              <div v-if="(featureDetails['bulk_approve']?.groups.length || 0) > 1" class="mb-3">
                <GroupSelector
                  :groups="selectorBulkApproveGroupOptions"
                  :feature-name="`bulk_approve`"
                  :start-full="true"
                  multiple
                  @change="handleGroupSelection($event, 'bulk_approve')"
                />
              </div>
              <pep-pharos-checkbox-group
                :value="bulkApproveReversals"
                aria-describedby="bulk-approve-modal-description"
                @input="handleBulkApproveReversals"
              >
                <ul>
                  <!-- Search Result for Bulk Approvals -->
                  <li
                    v-for="(doc, index) in secondarySearchResults"
                    :key="doc.iid"
                    :class="{ 'pt-6': index > 0 }"
                  >
                    <div>
                      <div class="display-flex flex-direction-row">
                        <pep-pharos-icon
                          id="bulk-approve-modal-description"
                          name="exclamation-inverse"
                          :a11y-title="'Previously Denied Material'"
                          class="mr-3 mb-0 fill-coral-50"
                        />
                        <SearchResult :doc="doc" :hide-details="true" :hide-buttons="true" small />
                      </div>
                      <div class="ml-7 mt-4">
                        <pep-pharos-checkbox
                          :checked="bulkApproveReversals.includes(doc._id)"
                          :value="doc._id"
                        >
                          <span slot="label" class="display-flex"> Approve with the set? </span>
                        </pep-pharos-checkbox>
                      </div>
                    </div>
                  </li>
                </ul>
              </pep-pharos-checkbox-group>
              <div class="display-grid">
                <pep-pharos-pagination
                  v-if="secondarySearchTotal > secondaryLimit"
                  class="pagination"
                  :total-results="secondarySearchTotal"
                  :page-size="secondaryLimit"
                  :current-page="secondaryPageNo"
                  @prev-page="changeSecondaryPage(secondaryPageNo - 1)"
                  @next-page="changeSecondaryPage(secondaryPageNo + 1)"
                />
              </div>
            </div>
            <div slot="footer" class="approve-all-actions">
              <pep-pharos-button
                variant="secondary"
                @click.prevent.stop="showApproveAllModal = false"
              >
                Cancel
              </pep-pharos-button>
              <pep-pharos-button
                :disabled="secondarySearching || !selectedGroups['bulk_approve']?.length"
                @click.prevent.stop="handleWithLog(submitBulkApprovalLog, submitApproveAll)"
              >
                Submit
              </pep-pharos-button>
            </div>
          </ModalSheet>
        </div>
      </div>
      <div
        v-if="restrictedListLastUpdated && showDownloadButton"
        class="search-results-header__last_updated"
      >
        Last Updated:
        {{ defaultLocaleDateString(new Date(restrictedListLastUpdated)) }}
      </div>
    </div>
    <div v-if="searchTotal" :class="{ 'search-results': !requestsPage }">
      <div class="results-list display-grid">
        <div>
          <pep-pharos-button
            v-if="showDownloadButton"
            class="mr-5"
            variant="secondary"
            icon-left="download"
            @click.prevent.stop="coreStore.$api.global_restricts.download"
          >
            Download full list
          </pep-pharos-button>

          <pep-pharos-button
            variant="secondary"
            icon-right="chevron-down"
            data-dropdown-menu-id="sort-by-drop"
          >
            Sort By: {{ (sortOptions.find((opt) => opt.value === sort) || {}).label }}
          </pep-pharos-button>
          <pep-pharos-dropdown-menu id="sort-by-drop" full-width>
            <pep-pharos-dropdown-menu-item
              v-for="opt in sortOptions"
              :key="opt.value"
              @click="handleSortOrder(opt.value)"
            >
              {{ opt.label }}
            </pep-pharos-dropdown-menu-item>
          </pep-pharos-dropdown-menu>
        </div>
        <ol>
          <!-- Search Result -->
          <li v-for="doc in searchResults" :key="doc.iid" class="mt-7">
            <SearchResult
              :doc="doc"
              :hide-description="!userStore.features['view_book_description']"
              :hide-abstract="!userStore.features['view_abstract']"
              :hide-snippets="!userStore.features['view_snippet']"
            />
          </li>
        </ol>
        <pep-pharos-pagination
          v-if="searchTotal > pageLimit"
          class="pagination"
          :total-results="searchTotal"
          :page-size="pageLimit"
          :current-page="pageNo"
          @prev-page="changePage(pageNo - 1)"
          @next-page="changePage(pageNo + 1)"
        />
      </div>
    </div>
  </div>
</template>
<style scoped lang="scss">
.approve-all-actions {
  display: grid;
  grid-template-columns: repeat(2, max-content);
  justify-content: end;
  gap: var(--pharos-spacing-1-x);
}
// Bottom spacing lives on the results container itself (not just the pagination control) so the
// page keeps consistent spacing above the footer even when there aren't enough results to paginate.
.results-list.display-grid {
  margin-bottom: var(--pharos-spacing-5-x);
}
.pagination {
  justify-self: end;
  margin-top: var(--pharos-spacing-2-x) !important;
}
.search-results-header {
  &__last_updated {
    font-size: var(--pharos-type-scale-2);
    color: var(--pharos-color-marble-gray-40);
    grid-column: span 12;
    margin-bottom: var(--pharos-spacing-one-half-x);
  }
}
.search-suggestions {
  margin-top: var(--pharos-spacing-1-x);
  &__list {
    margin-top: var(--pharos-spacing-one-half-x);
    list-style-type: disc;
    padding-left: var(--pharos-spacing-one-and-a-half-x);
  }
}
</style>
