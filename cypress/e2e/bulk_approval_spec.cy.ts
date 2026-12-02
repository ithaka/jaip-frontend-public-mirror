import { handleLocation } from './helpers'
import { routes } from '../../src/config/api'
import { RequestStatusLabel } from '../../src/interfaces/RequestStatus'

describe('Bulk approval', () => {
  const approveAllDialog =
    'pep-pharos-modal#approve-all-modal[open], pep-pharos-sheet#approve-all-sheet[open]'
  const bulkUndoDialog = 'pep-pharos-modal[open], pep-pharos-sheet[open]'

  context('As a student', () => {
    beforeEach(() => {
      cy.intercept('GET', routes.auth.get, {
        fixture: 'auth/users/student__one_group_view_pdf__response.json',
      }).as('auth')
      cy.intercept('GET', routes.disciplines.get, { fixture: 'disciplines/response.json' }).as(
        'disciplines',
      )
      cy.intercept('POST', routes.search.basic, { fixture: 'search/term_given__response.json' }).as(
        'search',
      )
      cy.intercept('GET', routes.alerts.get, { statusCode: 200, body: { alerts: [], count: 0 } }) // no alerts
        .as('alerts')
      cy.intercept('GET', routes.environment.get, { environment: 'test' }) // no alerts
        .as('env')

      handleLocation('/search?term=mary+mcleod+bethune', cy, 'searchPage', 'pep')
      cy.visit('/search?term=mary+mcleod+bethune')
      cy.wait(['@searchPage', '@alerts', '@env', '@auth', '@disciplines', '@search'])
    })

    it('Shows a status indicator for articles from bulk approved disciplines', () => {
      cy.get('.search-result').first().contains('Status: Approved by subject')
    })

    it('Shows a status indicator for articles from bulk approved journals', () => {
      cy.intercept('POST', routes.search.basic, {
        fixture: 'search/term_given__journal_approved__response.json',
      }).as('search')
      cy.visit('/search?term=mary+mcleod+bethune')
      cy.wait(['@searchPage', '@alerts', '@env', '@auth', '@disciplines', '@search'])
      cy.get('.search-result').first().contains('Status: Approved by journal')
    })

    it('Shows a status icon for bulk approved disciplines', () => {
      cy.get('.search-facets pep-pharos-button')
        .contains('Show 68 More', { matchCase: false })
        .click()

      // There is no cy.hover(), and cy.trigger() doesn't work with the pharos tooltip.
      // So there is no good way to test the visibility of the tooltip text.
      cy.get('.search-facets span')
        .contains(/^History$/)
        .parents('div[slot="label"]')
        .find('[data-tooltip-id="approval_history-discipline"]')
        .scrollIntoView()

      cy.get('.search-facets span')
        .contains(/^History$/)
        .parents('div[slot="label"]')
        .find('[data-tooltip-id="approval_history-discipline"]')
        .should('be.visible')
    })

    it('Displays the PDF button for bulk-approved articles', () => {
      cy.get('.search-result').first().contains('Read', { matchCase: false }).should('be.visible')
    })

    it('Treats globally approved articles as approved and displays their global status', () => {
      cy.fixture('search/term_given__response.json').then((response) => {
        response.docs[0].mediaReviewStatuses['1'].status = RequestStatusLabel.GloballyApproved
        response.docs[0].mediaReviewStatuses['1'].statusLabel = RequestStatusLabel.GloballyApproved
        cy.intercept('POST', routes.search.basic, { body: response }).as('globalSearch')
      })
      cy.visit('/search?term=mary+mcleod+bethune')
      cy.wait('@globalSearch')
      cy.get('.search-result')
        .first()
        .within(() => {
          cy.contains('Status: All subjects approved').should('be.visible')
          cy.contains('pep-pharos-button', /^Read$/).should('be.visible')
          cy.contains('pep-pharos-button', 'Request').should('not.exist')
        })
    })
  })

  context('As an admin', () => {
    beforeEach(() => {
      cy.viewport(1280, 800)
      cy.intercept('GET', routes.auth.get, {
        fixture: 'auth/users/admin__one_group_bulk_approve__response.json',
      }).as('auth')
      cy.intercept('GET', routes.environment.get, { environment: 'test' }) // no alerts
        .as('env')
      cy.intercept('GET', routes.disciplines.get, { fixture: 'disciplines/response.json' }).as(
        'disciplines',
      )
      cy.intercept('POST', routes.search.basic, {
        fixture: 'admin_search/term_given__response.json',
      }).as('search')
      cy.intercept('POST', routes.search.status('denied'), {
        fixture: 'admin_search/denied__response.json',
      }).as('denied')
      cy.intercept('POST', routes.approvals.bulk, { body: '' }).as('bulk')
      cy.intercept('POST', routes.approvals.global, { statusCode: 201, body: '' }).as('global')
      cy.intercept('POST', routes.features.grouped.get, {
        fixture: 'auth/features/basic_features.json',
      }).as('features')
      cy.intercept('GET', routes.alerts.get, { statusCode: 200, body: { alerts: [], count: 0 } }) // no alerts
        .as('alerts')
      handleLocation('/search?term=&page=1', cy, 'searchPage', 'pep-admin')
      cy.visit('/search?term=&page=1')
      cy.wait(['@searchPage', '@alerts', '@env', '@auth', '@features', '@disciplines', '@search'])
    })

    context('The approve all button', () => {
      it('Displays when no search term or filter are set', () => {
        cy.get('pep-pharos-button').contains('Approve All', { matchCase: false })
      })

      it('Displays when no search term or filter are set except a discipline', () => {
        cy.intercept('GET', routes.journals.get('africanamericanstudies-discipline'), {
          fixture: 'disciplines/afam__response.json',
        }).as('afam')

        cy.get('pep-pharos-checkbox')
          .contains('African American Studies', { matchCase: false })
          .click()
        cy.wait(['@afam', '@search'])
        cy.contains('Mary McLeod Bethune') // wait for render

        cy.get('pep-pharos-button').contains('Approve All', { matchCase: false })
      })

      it('Displays when research reports is selected as a filter', () => {
        cy.get('pep-pharos-checkbox[value="research_report"]').first().click()

        cy.get('.search-facets pep-pharos-button')
          .contains('Show 68 More', { matchCase: false })
          .click()

        cy.get('pep-pharos-checkbox[value="research_report"]').last().should('have.attr', 'checked')

        cy.wait('@search')
        cy.get('pep-pharos-button').contains('Approve All', { matchCase: false })
      })

      it('Displays when no search term or filter are set except a journal', () => {
        cy.intercept('POST', routes.search.basic, {
          fixture: `admin_search/no_term_given__journal__response.json`,
        }).as('search-termless')
        cy.intercept('GET', routes.journals.get('africanamericanstudies-discipline'), {
          fixture: `disciplines/journals__response.json`,
        }).as('afam')

        // Select a discipline from the dropdown to access a journal list
        cy.get('pep-pharos-combobox[placeholder="Select a subject"]').scrollIntoView()
        cy.get('pep-pharos-combobox[placeholder="Select a subject"]')
          .should('be.visible')
          .shadow()
          .find('input')
          .click()
        cy.get('pep-pharos-combobox[placeholder="Select a subject"]')
          .should('be.visible')
          .shadow()
          .find('input')
          .type('{downarrow}{enter}')
        cy.wait('@afam')

        // Click on the first journal
        cy.get('pep-pharos-checkbox')
          .contains('African American Review')
          .parents('pep-pharos-checkbox')
          .click()
        cy.wait(['@search-termless'])
        cy.contains('Civil Rights Litigation')
      })

      it('Does not display when there is a search term', () => {
        handleLocation('/search?term=mary+mcleod+bethune', cy, 'searchPage', 'pep-admin')
        cy.visit('/search?term=mary+mcleod+bethune')
        cy.wait(['@searchPage', '@alerts', '@env', '@auth', '@disciplines', '@search'])
        cy.get('pep-pharos-button')
          .contains('Approve All', { matchCase: false })
          .should('not.exist')
      })

      it('Does not display when there is a filter', () => {
        cy.get('pep-pharos-checkbox[value="journal"]').click()
        cy.wait('@search')

        // Wait for re-render after the filter applies.
        cy.contains('Mary McLeod Bethune', { matchCase: false })

        cy.get('pep-pharos-button')
          .contains('Approve All', { matchCase: false })
          .should('not.exist')
      })
    })

    it('Approves all disciplines when no journals or disciplines are selected', () => {
      cy.get('pep-pharos-button').contains('Approve All', { matchCase: false }).click()

      cy.get(approveAllDialog).contains('pep-pharos-button', 'Submit').click()
      cy.wait('@global')
        .its('request.body')
        .should('deep.eq', { group_ids: [1] })
      cy.get('@bulk.all').should('have.length', 0)

      cy.wait(['@denied', '@disciplines'])
    })

    it('Creates global approval when every discipline is explicitly selected', () => {
      cy.fixture('disciplines/response.json').then((disciplines) => {
        cy.intercept('GET', routes.disciplines.get, { body: disciplines.slice(0, 2) }).as(
          'allDisciplines',
        )
      })
      cy.intercept('GET', routes.journals.get('africanamericanstudies-discipline'), { body: [] })
      cy.intercept('GET', routes.journals.get('africanstudies-discipline'), { body: [] })
      cy.visit('/search?term=&page=1')
      cy.wait(['@allDisciplines', '@search'])
      cy.get('#filters pep-pharos-checkbox[value="africanamericanstudies-discipline"]').click()
      cy.wait('@search')
      cy.get('#filters pep-pharos-checkbox[value="africanstudies-discipline"]').click()
      cy.wait('@search')
      cy.contains('pep-pharos-button', 'Approve All').click()
      cy.get(approveAllDialog).contains('pep-pharos-button', 'Submit').click()
      cy.wait('@global')
        .its('request.body')
        .should('deep.eq', { group_ids: [1] })
      cy.get('@bulk.all').should('have.length', 0)
    })

    it('Displays denial information for previously denied items that are part of bulk approvals', () => {
      cy.get('pep-pharos-button').contains('Approve All', { matchCase: false }).click()
      cy.get(approveAllDialog).contains('This includes articles that were previously denied')
      cy.get(approveAllDialog)
        .find('pep-pharos-checkbox-group li')
        .first()
        .find('pep-pharos-icon.fill-coral-50') // denied articles have a visual indicator

      cy.wait('@denied')
    })

    it('Lets you add previously denied articles to bulk approval sets', () => {
      cy.get('pep-pharos-button').contains('Approve All', { matchCase: false }).click()
      cy.get(approveAllDialog)
        .find('li pep-pharos-checkbox')
        .first()
        .contains('Approve with the set?')
        .click()

      cy.get(approveAllDialog)
        .contains('pep-pharos-button', 'Submit', { matchCase: false })
        .scrollIntoView()

      cy.get(approveAllDialog)
        .contains('pep-pharos-button', 'Submit', { matchCase: false })
        .click({ force: true })

      cy.fixture('approvals/bulk__plus_one__request.json').then((request) => {
        cy.wait('@global')
          .its('request.body')
          .should('deep.eq', { group_ids: [1] })
        cy.wait('@bulk')
          .its('request.body')
          .should('deep.eq', {
            ...request,
            disciplines: [],
            journals: [],
          })
      })

      cy.wait(['@denied', '@disciplines'])
    })

    it('Reports when global approval succeeds but previously denied articles fail', () => {
      cy.intercept('POST', routes.approvals.bulk, { statusCode: 500, body: '' }).as('bulkFailure')
      cy.window().then((win) => {
        win.document.addEventListener('pharos-toast-open', cy.stub().as('toast'))
      })
      cy.contains('pep-pharos-button', 'Approve All').click()
      cy.get(approveAllDialog).find('li pep-pharos-checkbox').first().click()
      cy.get(approveAllDialog).contains('pep-pharos-button', 'Submit').click({ force: true })

      cy.wait('@global')
      cy.wait('@bulkFailure')
      cy.get('@toast').should('have.been.calledWithMatch', {
        detail: {
          content:
            'Oops! All subjects were approved, but the selected previously denied articles could not be approved.',
          status: 'error',
        },
      })
    })

    it('Reports a failed global approval without submitting the selected articles', () => {
      cy.intercept('POST', routes.approvals.global, { statusCode: 500, body: '' }).as(
        'globalFailure',
      )
      cy.window().then((win) => {
        win.document.addEventListener('pharos-toast-open', cy.stub().as('toast'))
      })
      cy.contains('pep-pharos-button', 'Approve All').click()
      cy.get(approveAllDialog).find('li pep-pharos-checkbox').first().click()
      cy.get(approveAllDialog).contains('pep-pharos-button', 'Submit').click({ force: true })

      cy.wait('@globalFailure')
      cy.get('@toast').should('have.been.calledWithMatch', {
        detail: {
          content: 'Oops! There was an error and your approval was not submitted.',
          status: 'error',
        },
      })
      cy.get('@bulk.all').should('have.length', 0)
    })

    it('Lets you add disciplines to the bulk approval list', () => {
      cy.intercept('GET', routes.journals.get('africanamericanstudies-discipline'), {
        body: '',
      }).as('afam')
      cy.intercept('GET', routes.journals.get('law-discipline'), { body: '' }).as('law')
      cy.intercept('GET', routes.journals.get('criminologycriminaljustice-discipline'), {
        body: '',
      }).as('crim')

      cy.get('.search-facets pep-pharos-button')
        .contains('Show 68 More', { matchCase: false })
        .click()

      cy.get('pep-pharos-checkbox[value="africanamericanstudies-discipline"]').click()

      // The page rerenders after each search, and triggers a search after each
      // click of a discipline filter; we need to make sure all these rerenders
      // have completed for the button to be present & clickable.
      cy.wait(['@search', '@afam'])
      cy.contains('Mary McLeod Bethune', { matchCase: false })

      cy.get('pep-pharos-checkbox[value="criminologycriminaljustice-discipline"]').click()
      cy.wait(['@search', '@crim'])
      cy.contains('Clarifying our Vision with the Facts', { matchCase: false })

      cy.get('pep-pharos-checkbox[value="law-discipline"]').click()
      cy.wait(['@search', '@law'])
      cy.contains('We Specialize in the Wholly Impossible', { matchCase: false })

      cy.get('pep-pharos-button').contains('Approve all', { matchCase: false }).click()

      cy.get(approveAllDialog).contains(
        'This will add all material in African American Studies, Criminology & Criminal Justice, and Law from all journals.',
      )

      cy.get(approveAllDialog)
        .find('pep-pharos-button')
        .contains('Submit', { matchCase: false })
        .click()

      cy.fixture('approvals/bulk__disciplines__request.json').then((request) => {
        cy.wait('@bulk').its('request.body').should('deep.eq', request)
      })

      cy.wait(['@disciplines'])
    })

    it('Lets you add journals to the bulk approval list', () => {
      cy.intercept('GET', routes.journals.get('africanamericanstudies-discipline'), {
        fixture: 'disciplines/afam__response.json',
      }).as('afam')

      // Select a discipline from the dropdown to access a journal list
      cy.get('pep-pharos-combobox[placeholder="Select a subject"]').scrollIntoView()
      cy.get('pep-pharos-combobox[placeholder="Select a subject"]')
        .should('be.visible')
        .shadow()
        .find('input')
        .click()
      cy.get('pep-pharos-combobox[placeholder="Select a subject"]')
        .should('be.visible')
        .shadow()
        .find('input')
        .type('{downarrow}{enter}')
      cy.wait('@afam')

      cy.get('.search-facets pep-pharos-button')
        .contains('Show 13 More', { matchCase: false })
        .click()

      cy.get('pep-pharos-checkbox').contains('Fire!!!').click()

      cy.wait(['@search'])
      cy.contains('Mary McLeod Bethune')

      cy.get('pep-pharos-button').contains('Approve all', { matchCase: false }).click()

      cy.get(approveAllDialog).contains('This will add all material in all subjects from Fire!!!')

      cy.get(approveAllDialog)
        .find('pep-pharos-button')
        .contains('Submit', { matchCase: false })
        .click()

      cy.fixture('approvals/bulk__journals__request.json').then((request) => {
        cy.wait('@bulk').its('request.body').should('deep.eq', request)
      })

      cy.wait(['@disciplines'])
    })

    it('Displays an indicator for bulk approved disciplines', () => {
      cy.intercept('POST', routes.disciplines.get, {
        fixture: 'disciplines/with_bulk_approval__response.json',
      })

      cy.get('.search-facets pep-pharos-button')
        .contains('Show 68 More', { matchCase: false })
        .click()

      cy.get('.search-facets span')
        .contains(/^History$/)
        .parents('div[slot="label"]')
        .find('[data-tooltip-id="approval_history-discipline"]')
        .scrollIntoView()

      cy.get('.search-facets span')
        .contains(/^History$/)
        .parents('div[slot="label"]')
        .find('[data-tooltip-id="approval_history-discipline"]')

        .should('be.visible')
    })

    it('Displays an indicator for bulk approved journals', () => {
      cy.intercept('GET', routes.journals.get('africanamericanstudies-discipline'), {
        fixture: 'disciplines/afam__response.json',
      }).as('afam')

      cy.get('pep-pharos-combobox[placeholder="Select a subject"]').scrollIntoView()
      cy.get('pep-pharos-combobox[placeholder="Select a subject"]')
        .should('be.visible')
        .shadow()
        .find('input')
        .click()
      cy.get('pep-pharos-combobox[placeholder="Select a subject"]')
        .should('be.visible')
        .shadow()
        .find('input')
        .type('{downarrow}{enter}')
      cy.wait('@afam')

      // Click on the first journal
      cy.get('pep-pharos-checkbox')
        .contains('African American Review')
        .parents('pep-pharos-checkbox')

      cy.get('[data-cy="filter-checkbox-label"]')
        .contains('African American Review')
        .parents('div[slot="label"]')
        .find('[data-tooltip-id="approval_abb70559-9665-3b42-aa8a-42535bf6f3c0"]')
    })

    it('Has a bulk undo feature', () => {
      cy.intercept('POST', routes.approvals.bulkUndo, { body: '' }).as('bulkUndo')
      cy.get('.search-facets pep-pharos-button')
        .contains('Show 68 More', { matchCase: false })
        .click()

      cy.get('.search-facets span')
        .contains(/^History$/)
        .parents('div[slot="label"]')
        .find('pep-pharos-icon')
        .scrollIntoView()

      cy.get('.search-facets span')
        .contains(/^History$/)
        .parents('div[slot="label"]')
        .find('pep-pharos-icon')
        .click()
      cy.get(bulkUndoDialog).within(() => {
        cy.contains(
          'All materials in History will no longer be automatically available at Ithaka',
        ).should('be.visible')
        cy.contains('pep-pharos-button', 'Confirm and remove').click()
      })

      cy.fixture('approvals/bulk_undo__request.json').then((request) => {
        cy.wait('@bulkUndo').its('request.body').should('deep.eq', request)
      })

      cy.wait('@disciplines')
    })

    for (const itemType of ['discipline', 'journal']) {
      it(`Removes global approval from a globally approved ${itemType} icon`, () => {
        cy.intercept('POST', routes.approvals.globalUndo, { statusCode: 201, body: '' }).as(
          'globalUndo',
        )
        cy.intercept('POST', routes.approvals.bulkUndo, { body: '' }).as('bulkUndo')
        if (itemType === 'discipline') {
          cy.fixture('disciplines/response.json').then((disciplines) => {
            disciplines[0].bulk_approval = [
              { status: RequestStatusLabel.GloballyApproved, groupID: 1, groupName: 'Ithaka' },
            ]
            cy.intercept('GET', routes.disciplines.get, { body: disciplines }).as('globalItems')
          })
          cy.visit('/search?term=&page=1')
          cy.wait('@globalItems')
        } else {
          cy.fixture('disciplines/afam__response.json').then((journals) => {
            journals[0].bulk_approval = [
              { status: RequestStatusLabel.GloballyApproved, groupID: 1, groupName: 'Ithaka' },
            ]
            cy.intercept('GET', routes.journals.get('africanamericanstudies-discipline'), {
              body: journals,
            }).as('globalItems')
          })
          cy.get('pep-pharos-combobox[placeholder="Select a subject"]')
            .shadow()
            .find('input')
            .type('{downarrow}{enter}')
          cy.wait('@globalItems')
        }
        cy.get('.search-facets [data-tooltip-id^="approval_"]').first().click()
        cy.get(bulkUndoDialog).within(() => {
          cy.contains(
            'All subjects and journals will no longer be automatically available at Ithaka',
          ).should('be.visible')
          cy.contains('pep-pharos-button', 'Confirm and remove').click()
        })
        cy.wait('@globalUndo')
          .its('request.body')
          .should('deep.eq', { group_ids: [1] })
        cy.get('@bulkUndo.all').should('have.length', 0)
      })
    }

    it('Reports a refresh failure separately from a successful undo', () => {
      cy.fixture('disciplines/response.json').then((disciplines) => {
        disciplines[0].bulk_approval = [
          { status: RequestStatusLabel.GloballyApproved, groupID: 1, groupName: 'Ithaka' },
        ]
        cy.intercept('GET', routes.disciplines.get, { body: disciplines }).as('globalItems')
      })
      cy.intercept('POST', routes.approvals.globalUndo, { statusCode: 201, body: '' }).as(
        'globalUndo',
      )
      cy.visit('/search?term=&page=1')
      cy.wait(['@globalItems', '@search'])
      cy.window().then((win) => {
        win.document.addEventListener('pharos-toast-open', cy.stub().as('toast'))
      })
      cy.intercept('GET', routes.disciplines.get, { statusCode: 500, body: '' }).as(
        'refreshFailure',
      )
      cy.get('[data-tooltip-id="approval_africanamericanstudies-discipline"]').click()
      cy.get(bulkUndoDialog).contains('pep-pharos-button', 'Confirm and remove').click()
      cy.wait(['@globalUndo', '@refreshFailure'])
      cy.get('@toast').should('have.been.calledWithMatch', {
        detail: { content: 'Your change has been submitted.', status: 'success' },
      })
      cy.get('@toast').should('have.been.calledWithMatch', {
        detail: {
          content: 'Oops! There was an error refreshing your data. Please refresh your browser.',
          status: 'error',
        },
      })
    })
  })
  context('As an admin with multiple groups', () => {
    beforeEach(() => {
      cy.viewport(1280, 800)
      cy.intercept('GET', routes.auth.get, {
        fixture: 'auth/users/admin__two_groups_bulk_approve__response.json',
      }).as('auth')
      cy.intercept('GET', routes.environment.get, { environment: 'test' }) // no alerts
        .as('env')
      cy.intercept('GET', routes.disciplines.get, { fixture: 'disciplines/response.json' }).as(
        'disciplines',
      )
      cy.intercept('POST', routes.search.basic, {
        fixture: 'admin_search/term_given__response.json',
      }).as('search')
      cy.intercept('POST', routes.search.status('denied'), {
        fixture: 'admin_search/denied__response.json',
      }).as('denied')
      cy.intercept('POST', routes.approvals.bulk, { body: '' }).as('bulk')
      cy.intercept('POST', routes.approvals.global, { statusCode: 201, body: '' }).as('global')
      cy.intercept('POST', routes.features.grouped.get, {
        fixture: 'auth/features/basic_features.json',
      }).as('features')
      cy.intercept('GET', routes.alerts.get, { statusCode: 200, body: { alerts: [], count: 0 } }) // no alerts
        .as('alerts')
      handleLocation('/search?term=&page=1', cy, 'searchPage', 'pep-admin')
      cy.visit('/search?term=&page=1')
      cy.wait(['@searchPage', '@alerts', '@env', '@auth', '@features', '@disciplines', '@search'])
    })

    it('Keeps denied articles unchanged when the approval groups change', () => {
      cy.contains('pep-pharos-button', 'Approve All').click()
      cy.wait('@denied')
      cy.get(approveAllDialog).contains('Qualified Immunity and Unqualified Assumptions')

      cy.get(approveAllDialog).find('.group-selector-combobox').shadow().find('input').click()
      cy.get(approveAllDialog)
        .find('.group-selector-combobox')
        .shadow()
        .find('[role="option"][aria-label="Ithaka"]')
        .click()

      cy.get(approveAllDialog).contains('Qualified Immunity and Unqualified Assumptions')
      cy.get('@denied.all').should('have.length', 1)

      cy.get(approveAllDialog).contains('pep-pharos-button', 'Submit').click()
      cy.wait('@global')
        .its('request.body')
        .should('deep.eq', { group_ids: [1] })
    })

    it('Approves all disciplines in both groups when no journals or disciplines are selected', () => {
      cy.get('pep-pharos-button').contains('Approve All', { matchCase: false }).click()
      cy.wait('@denied')

      cy.get(approveAllDialog).find('.group-selector-combobox').should('be.visible')
      cy.get(approveAllDialog).find('.group-selector-combobox').click()
      cy.get(approveAllDialog).find('.group-selector-combobox option').should('have.length', 3)
      cy.get(approveAllDialog)
        .find('.group-selector-combobox option')
        .eq(0)
        .contains('All Groups', { matchCase: false })
      cy.get(approveAllDialog)
        .find('.group-selector-combobox option')
        .eq(1)
        .contains('Ilium', { matchCase: false })
      cy.get(approveAllDialog)
        .find('.group-selector-combobox option')
        .eq(2)
        .contains('Ithaka', { matchCase: false })

      cy.get(approveAllDialog)
        .contains('pep-pharos-button', 'Submit', { matchCase: false })
        .scrollIntoView()

      cy.get(approveAllDialog)
        .contains('pep-pharos-button', 'Submit', { matchCase: false })
        .click({ force: true })

      cy.wait('@global')
        .its('request.body')
        .should('deep.eq', { group_ids: [1, 2] })
      cy.get('@bulk.all').should('have.length', 0)
      cy.wait('@disciplines')
    })

    it('Removes global and discipline approvals at their respective group scopes', () => {
      cy.fixture('disciplines/response.json').then((disciplines) => {
        disciplines[0].bulk_approval = [
          { status: RequestStatusLabel.GloballyApproved, groupID: 1, groupName: 'Ithaka' },
          { status: RequestStatusLabel.Approved, groupID: 2, groupName: 'Ilium' },
        ]
        cy.intercept('GET', routes.disciplines.get, { body: disciplines }).as('mixedDisciplines')
      })
      cy.intercept('POST', routes.approvals.globalUndo, { statusCode: 201, body: '' }).as(
        'globalUndo',
      )
      cy.intercept('POST', routes.approvals.bulkUndo, { body: '' }).as('bulkUndo')
      cy.visit('/search?term=&page=1')
      cy.wait(['@mixedDisciplines', '@search'])
      cy.get('[data-tooltip-id="approval_africanamericanstudies-discipline"]').click()
      cy.get(bulkUndoDialog).within(() => {
        cy.contains('Please select at least one group to remove approval.').should('not.exist')
        cy.contains('pep-pharos-button', 'Confirm and remove').should('have.attr', 'disabled')
        cy.get('.group-selector-combobox').shadow().find('input').click()
        cy.get('.group-selector-combobox')
          .shadow()
          .find('[role="option"][aria-label="Ithaka"]')
          .click()
        cy.contains('Please select at least one group to remove approval.').should('not.exist')
        cy.contains('pep-pharos-button', 'clear').click()
        cy.contains('Please select at least one group to remove approval.').should('be.visible')
        cy.contains('pep-pharos-button', 'Confirm and remove').should('have.attr', 'disabled')
        cy.contains('pep-pharos-button', 'Cancel').click()
      })
      cy.get(bulkUndoDialog).should('not.exist')
      cy.get('[data-tooltip-id="approval_africanamericanstudies-discipline"]').click()
      cy.get(bulkUndoDialog).within(() => {
        cy.contains('Please select at least one group to remove approval.').should('not.exist')
        cy.get('.group-selector-combobox').shadow().find('input').click()
        cy.get('.group-selector-combobox')
          .shadow()
          .find('[role="option"][aria-label="Ithaka"]')
          .click()
        cy.get('.group-selector-combobox').shadow().find('input').click()
        cy.get('.group-selector-combobox')
          .shadow()
          .find('[role="option"][aria-label="Ilium"]')
          .click()
        cy.contains('Please select at least one group to remove approval.').should('not.exist')
        cy.contains(
          'All subjects and journals will no longer be automatically available at Ithaka',
        ).should('be.visible')
        cy.contains(
          'All materials in African American Studies will no longer be automatically available at Ilium',
        ).should('be.visible')
        cy.contains('pep-pharos-button', 'Confirm and remove').click()
      })
      cy.wait('@globalUndo')
        .its('request.body')
        .should('deep.eq', { group_ids: [1] })
      cy.wait('@bulkUndo')
        .its('request.body')
        .should('deep.eq', { groups: [2], code: 'africanamericanstudies-discipline' })
      cy.wait(['@mixedDisciplines', '@search'])
    })

    it('Updates other icons after a global approval is removed', () => {
      cy.fixture('disciplines/response.json').then((disciplines) => {
        disciplines[0].bulk_approval = [
          { status: RequestStatusLabel.GloballyApproved, groupID: 1, groupName: 'Ithaka' },
        ]
        disciplines[1].bulk_approval = [
          { status: RequestStatusLabel.GloballyApproved, groupID: 1, groupName: 'Ithaka' },
          { status: RequestStatusLabel.Approved, groupID: 2, groupName: 'Ilium' },
        ]
        cy.intercept('GET', routes.disciplines.get, { body: disciplines }).as('initialDisciplines')
      })
      cy.intercept('POST', routes.approvals.globalUndo, { statusCode: 201, body: '' }).as(
        'globalUndo',
      )
      cy.intercept('POST', routes.approvals.bulkUndo, { body: '' }).as('bulkUndo')
      cy.visit('/search?term=&page=1')
      cy.wait(['@initialDisciplines', '@search'])
      cy.fixture('disciplines/response.json').then((disciplines) => {
        disciplines[0].bulk_approval = []
        disciplines[1].bulk_approval = [
          { status: RequestStatusLabel.Approved, groupID: 2, groupName: 'Ilium' },
        ]
        cy.intercept('GET', routes.disciplines.get, { body: disciplines }).as('updatedDisciplines')
      })
      cy.get('[data-tooltip-id="approval_africanamericanstudies-discipline"]').click()
      cy.get(bulkUndoDialog).contains('pep-pharos-button', 'Confirm and remove').click()
      cy.wait(['@globalUndo', '@updatedDisciplines', '@search'])

      cy.get('[data-tooltip-id="approval_africanstudies-discipline"]').click()
      cy.get(bulkUndoDialog).within(() => {
        cy.get('.group-selector-combobox').should('not.exist')
        cy.contains(
          'All materials in African Studies will no longer be automatically available at Ilium',
        )
        cy.contains('pep-pharos-button', 'Confirm and remove').click()
      })
      cy.wait('@bulkUndo')
        .its('request.body')
        .should('deep.eq', { groups: [2], code: 'africanstudies-discipline' })
      cy.get('@globalUndo.all').should('have.length', 1)
    })

    for (const scenario of [
      { globalStatus: 500, itemStatus: 201, failed: 'all subjects and journals at Ithaka' },
      { globalStatus: 201, itemStatus: 500, failed: 'African American Studies at Ilium' },
      { globalStatus: 500, itemStatus: 500, failed: '' },
    ]) {
      it(`Reports undo outcomes for global ${scenario.globalStatus} and subject ${scenario.itemStatus}`, () => {
        cy.fixture('disciplines/response.json').then((disciplines) => {
          disciplines[0].bulk_approval = [
            { status: RequestStatusLabel.GloballyApproved, groupID: 1, groupName: 'Ithaka' },
            { status: RequestStatusLabel.Approved, groupID: 2, groupName: 'Ilium' },
          ]
          cy.intercept('GET', routes.disciplines.get, { body: disciplines }).as('mixedDisciplines')
        })
        cy.intercept('POST', routes.approvals.globalUndo, {
          statusCode: scenario.globalStatus,
          body: '',
        }).as('globalUndo')
        cy.intercept('POST', routes.approvals.bulkUndo, {
          statusCode: scenario.itemStatus,
          body: '',
          delay: 300,
        }).as('bulkUndo')
        cy.visit('/search?term=&page=1')
        cy.wait(['@mixedDisciplines', '@search'])
        cy.window().then((win) => {
          win.document.addEventListener('pharos-toast-open', cy.stub().as('toast'))
        })
        cy.get('[data-tooltip-id="approval_africanamericanstudies-discipline"]').click()
        cy.get(bulkUndoDialog).within(() => {
          for (const group of ['Ithaka', 'Ilium']) {
            cy.get('.group-selector-combobox').shadow().find('input').click()
            cy.get('.group-selector-combobox')
              .shadow()
              .find(`[role="option"][aria-label="${group}"]`)
              .click()
          }
          cy.contains('pep-pharos-button', 'Confirm and remove').click()
        })
        cy.wait(['@globalUndo', '@bulkUndo'])
        const content = scenario.failed
          ? `Oops! Some changes were submitted, but approval for ${scenario.failed} could not be removed.`
          : 'Oops! There was an error and the change was not submitted.'
        cy.get('@toast').should('have.been.calledWithMatch', {
          detail: { content, status: 'error' },
        })
        if (scenario.failed) {
          cy.wait(['@mixedDisciplines', '@search'])
        } else {
          cy.get('@mixedDisciplines.all').should('have.length', 1)
        }
      })
    }

    it('Lets you add disciplines to the bulk approval list', () => {
      cy.intercept('GET', routes.journals.get('africanamericanstudies-discipline'), {
        body: '',
      }).as('afam')
      cy.intercept('GET', routes.journals.get('law-discipline'), { body: '' }).as('law')
      cy.intercept('GET', routes.journals.get('criminologycriminaljustice-discipline'), {
        body: '',
      }).as('crim')

      cy.get('.search-facets pep-pharos-button')
        .contains('Show 68 More', { matchCase: false })
        .click()

      cy.get('#filters pep-pharos-checkbox[value="africanamericanstudies-discipline"]').click()

      cy.wait(['@search', '@afam'])
      cy.contains('Mary McLeod Bethune', { matchCase: false })

      cy.get('#filters pep-pharos-checkbox[value="criminologycriminaljustice-discipline"]').click()
      cy.wait(['@search', '@crim'])
      cy.contains('Clarifying our Vision with the Facts', { matchCase: false })

      cy.get('#filters pep-pharos-checkbox[value="law-discipline"]').click()
      cy.wait(['@search', '@law'])
      cy.contains('We Specialize in the Wholly Impossible', { matchCase: false })

      cy.get('pep-pharos-button').contains('Approve all', { matchCase: false }).click()

      cy.get(approveAllDialog).contains(
        'This will add all material in African American Studies, Criminology & Criminal Justice, and Law from all journals.',
      )

      cy.get(approveAllDialog).find('.group-selector-combobox').should('be.visible')
      cy.get(approveAllDialog).find('.group-selector-combobox').click()
      cy.get(approveAllDialog).find('.group-selector-combobox option').should('have.length', 3)
      cy.get(approveAllDialog)
        .find('.group-selector-combobox option')
        .eq(0)
        .contains('All Groups', { matchCase: false })
      cy.get(approveAllDialog)
        .find('.group-selector-combobox option')
        .eq(1)
        .contains('Ilium', { matchCase: false })
      cy.get(approveAllDialog)
        .find('.group-selector-combobox option')
        .eq(2)
        .contains('Ithaka', { matchCase: false })

      cy.get(approveAllDialog)
        .find('pep-pharos-button')
        .contains('Submit', { matchCase: false })
        .click()

      cy.fixture('approvals/bulk__two_groups_disciplines__request.json').then((request) => {
        cy.wait('@bulk').its('request.body').should('deep.eq', request)
      })

      cy.wait(['@disciplines'])
    })

    it('Lets you add journals to the bulk approval list', () => {
      cy.intercept('GET', routes.journals.get('africanamericanstudies-discipline'), {
        fixture: 'disciplines/afam__response.json',
      }).as('afam')

      // Select a discipline from the dropdown to access a journal list
      cy.get('pep-pharos-combobox[placeholder="Select a subject"]').scrollIntoView()
      cy.get('pep-pharos-combobox[placeholder="Select a subject"]')
        .should('be.visible')
        .shadow()
        .find('input')
        .click()
      cy.get('pep-pharos-combobox[placeholder="Select a subject"]')
        .should('be.visible')
        .shadow()
        .find('input')
        .type('{downarrow}{enter}')
      cy.wait('@afam')

      cy.get('.search-facets pep-pharos-button')
        .contains('Show 13 More', { matchCase: false })
        .click()

      cy.get('pep-pharos-checkbox').contains('Fire!!!').click()

      cy.wait(['@search'])
      cy.contains('Mary McLeod Bethune')

      cy.get('pep-pharos-button').contains('Approve all', { matchCase: false }).click()

      cy.get(approveAllDialog).contains('This will add all material in all subjects from Fire!!!')

      cy.get('pep-pharos-modal[open] .group-selector-combobox').should('be.visible')
      cy.get('pep-pharos-modal[open] .group-selector-combobox').click()
      cy.get('pep-pharos-modal[open] .group-selector-combobox option').should('have.length', 3)
      cy.get('pep-pharos-modal[open] .group-selector-combobox option')
        .eq(0)
        .contains('All Groups', { matchCase: false })
      cy.get('pep-pharos-modal[open] .group-selector-combobox option')
        .eq(1)
        .contains('Ilium', { matchCase: false })
      cy.get('pep-pharos-modal[open] .group-selector-combobox option')
        .eq(2)
        .contains('Ithaka', { matchCase: false })

      cy.get(approveAllDialog)
        .find('pep-pharos-button')
        .contains('Submit', { matchCase: false })
        .click()

      cy.fixture('approvals/bulk__two_groups_journals__request.json').then((request) => {
        cy.wait('@bulk').its('request.body').should('deep.eq', request)
      })

      cy.wait(['@disciplines'])
    })
  })
  context('As an admin without access', () => {
    beforeEach(() => {
      cy.intercept('GET', routes.auth.get, {
        fixture: 'auth/users/admin__one_group_get_users__response.json',
      }).as('auth')
      cy.intercept('GET', routes.environment.get, { environment: 'test' }) // no alerts
        .as('env')
      cy.intercept('GET', routes.disciplines.get, {
        fixture: 'disciplines/with_bulk_approval__response.json',
      }).as('disciplines')
      cy.intercept('POST', routes.search.basic, {
        fixture: 'admin_search/term_given__response.json',
      }).as('search')
      cy.intercept('POST', routes.search.status('denied'), {
        fixture: 'admin_search/denied__response.json',
      }).as('denied')
      cy.intercept('POST', routes.approvals.bulk, { body: '' }).as('bulk')
      cy.intercept('POST', routes.features.grouped.get, {
        fixture: 'auth/features/basic_features.json',
      }).as('features')
      cy.intercept('GET', routes.alerts.get, { statusCode: 200, body: { alerts: [], count: 0 } }) // no alerts
        .as('alerts')
      handleLocation('/search?term=&page=1', cy, 'searchPage', 'pep-admin')
      cy.visit('/search?term=&page=1')
      cy.wait(['@searchPage', '@alerts', '@env', '@auth', '@features', '@disciplines', '@search'])
    })

    context('The approve all button', () => {
      it('Does not display when admin does not have access', () => {
        // Approve All button does not appear
        cy.get('pep-pharos-button')
          .contains('Approve All', { matchCase: false })
          .should('not.exist')
      })
    })

    context('The bulk unto option', () => {
      it('Does not appear when admin does not have access', () => {
        cy.get('.search-facets pep-pharos-button')
          .contains('Show 68 More', { matchCase: false })
          .click()
        cy.get('.search-facets span')
          .contains(/^History$/)
          .parents('div[slot="label"]')
          .find('pep-pharos-icon')
          .click()
        cy.contains('Remove approval').should('not.exist')
      })
    })
  })
})
