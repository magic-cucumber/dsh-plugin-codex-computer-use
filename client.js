window.__ModuleLoader__.load({
  id: 'dsh-plugin-codex-computer-use',
  factory(require) {
    const React = require('react')
    const APPROVAL_QUESTION_ID = 'computer-use-mcp-approval'
    const APPROVAL_LOCALE_NAMESPACE = 'computerUseApproval'

    /** Approval-card copy, registered as its own Client locale namespace. */
    const APPROVAL_LOCALES = {
      en: { cancel: 'Cancel' },
      zh: { cancel: '取消' },
      ja: { cancel: 'キャンセル' },
      es: { cancel: 'Cancelar' },
      fr: { cancel: 'Annuler' },
      de: { cancel: 'Abbrechen' },
      ru: { cancel: 'Отмена' },
      pt: { cancel: 'Cancelar' },
    }

    const CANCEL_ROW_CLASS = 'dsh-computer-use-approval-cancel-row'
    const CANCEL_ALIGN_CLASS = 'dsh-computer-use-approval-cancel-align'
    const CANCEL_BUTTON_CLASS = 'dsh-computer-use-approval-cancel'

    /** Component-local control styling; theme tokens keep light and dark appearances aligned. */
    const CANCEL_STYLES = `
.${CANCEL_ROW_CLASS} {
  box-sizing: border-box;
  display: flex;
  justify-content: center;
  width: 100%;
  padding: 0 calc(var(--dsh-composer-side-clearance, 16px) + 16px) 12px;
}
.${CANCEL_ALIGN_CLASS} {
  display: flex;
  justify-content: flex-end;
  width: 100%;
  max-width: var(--dsh-chat-content-width, 880px);
}
.${CANCEL_BUTTON_CLASS} {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  margin: 0;
  padding: 0 10px;
  appearance: none;
  border: 1px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm, 8px);
  background: none;
  color: var(--dsw-alias-label-secondary);
  font-family: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
@media (hover: hover) {
  .${CANCEL_BUTTON_CLASS}:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}
.${CANCEL_BUTTON_CLASS}:active:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-active);
}
.${CANCEL_BUTTON_CLASS}:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
`

    /** Select only the approval question raised by this plugin's MCP connection. */
    function selectComputerUseApproval(pendingInteraction) {
      if (pendingInteraction?.kind !== 'question' || pendingInteraction.questions.length !== 1) return null
      const item = pendingInteraction.questions[0]
      if (item?.id !== APPROVAL_QUESTION_ID || item.intent?.kind !== 'approval') return null
      return { pending: pendingInteraction, item, intent: item.intent }
    }

    /** Present the Host's question through the shared approval card factory. */
    function ComputerUseApproval(props) {
      const { pending, item, intent } = props.matched
      const remember = intent.remember
      const answer = label => pending.answer({
        answers: [{ id: item.id, selected: [label] }],
      })

      let allowLabel
      if (intent.display === undefined) allowLabel = intent.approve
      else if (intent.display.approve !== undefined) {
        allowLabel = props.resolveText(intent.display.approve)
      }

      const card = {
        requestKey: pending.key,
        title: intent.display === undefined ? item.question : props.resolveText(intent.display.question),
        canAnswer: () => pending.snapshot().channel !== 'none' && !pending.snapshot().closed,
        onAllow: () => answer(intent.approve),
        onReject: () => answer(intent.reject),
      }
      if (item.detail !== undefined) {
        card.description = intent.display?.detail === undefined
          ? item.detail
          : props.resolveText(intent.display.detail)
      }
      if (intent.subject !== undefined) card.subject = intent.subject
      if (allowLabel !== undefined) card.allowLabel = allowLabel
      if (remember !== undefined) {
        card.remember = {
          onAllow: () => answer(remember.approve),
          onReject: () => answer(remember.reject),
        }
      }

      /** Dismiss through the question service's ASK_CANCELLED path without throwing. */
      function cancel() {
        try {
          const dismissal = pending.dismiss()
          if (dismissal !== undefined && dismissal !== null && typeof dismissal.catch === 'function') {
            dismissal.catch(() => {})
          }
        } catch {
          // A settled request or missing channel already ended this card; leaving it is safe.
        }
      }

      const cardElement = props.renderFactorySlot('conversation.approval.card', card)
      return React.createElement(
        React.Fragment,
        null,
        cardElement,
        React.createElement(
          'div',
          { className: CANCEL_ROW_CLASS, 'data-computer-use-approval-cancel-row': '' },
          React.createElement('style', null, CANCEL_STYLES),
          React.createElement(
            'div',
            { className: CANCEL_ALIGN_CLASS },
            React.createElement(
              'button',
              {
                type: 'button',
                className: CANCEL_BUTTON_CLASS,
                'data-computer-use-approval-cancel': '',
                onClick: cancel,
              },
              props.t('cancel'),
            ),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const resolveText = text => ctx.locale.resolveText(text)
        ctx.effect(
          () => ctx.locale.register(APPROVAL_LOCALE_NAMESPACE, APPROVAL_LOCALES),
          'computer-use: approval locale dictionaries',
        )
        ctx.slots.inject('conversation.composer', () => ctx.slots.register({
          name: 'conversation.composer',
          priority: -1,
          locale: APPROVAL_LOCALE_NAMESPACE,
          select: ({ pendingInteraction }) => selectComputerUseApproval(pendingInteraction),
          inject: () => ({ resolveText }),
        }, ComputerUseApproval))
      },
    }
  },
})
