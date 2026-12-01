import {act, render, screen} from '@testing-library/react-native';

import useTransactionThreadReportID from '@hooks/useTransactionThreadReportID';

import {LinkedExpenseCommentProvider, useLinkedExpenseCommentOwner} from '@pages/inbox/LinkedExpenseCommentContext';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Report, ReportAction} from '@src/types/onyx';

import React from 'react';
import {View} from 'react-native';
import Onyx from 'react-native-onyx';

import createMock from '../utils/createMock';
import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';

jest.mock('@expensify/react-native-hybrid-app', () => ({isHybridApp: () => false}));
jest.mock('@hooks/useTransactionThreadReportID');

const EXPENSE_REPORT_ID = '101';
const THREAD_REPORT_ID = '102';
const COMMENT_ID = '301';
const expenseReportKey = `${ONYXKEYS.COLLECTION.REPORT}${EXPENSE_REPORT_ID}` as const;
const threadActionsKey = `${ONYXKEYS.COLLECTION.REPORT_ACTIONS}${THREAD_REPORT_ID}` as const;

function Owner() {
    return <View testID={useLinkedExpenseCommentOwner() ?? 'route-report'} />;
}

function renderLinkedExpense(commentID: string) {
    return (
        <LinkedExpenseCommentProvider
            reportID={EXPENSE_REPORT_ID}
            reportActionID={commentID}
        >
            <Owner />
        </LinkedExpenseCommentProvider>
    );
}

describe('linked comments displayed inline in Spend', () => {
    beforeAll(() => Onyx.init({keys: ONYXKEYS}));

    beforeEach(async () => {
        jest.mocked(useTransactionThreadReportID).mockImplementation((reportID) => ({
            effectiveTransactionThreadReportID: reportID === EXPENSE_REPORT_ID ? THREAD_REPORT_ID : undefined,
            transactionThreadReportID: reportID === EXPENSE_REPORT_ID ? THREAD_REPORT_ID : undefined,
            reportActions: [],
        }));
        const report = createMock<Report>({reportID: EXPENSE_REPORT_ID, type: CONST.REPORT.TYPE.EXPENSE, transactionCount: 1});
        const comment = createMock<ReportAction>({reportActionID: COMMENT_ID, actionName: CONST.REPORT.ACTIONS.TYPE.ADD_COMMENT});
        await Onyx.multiSet({[expenseReportKey]: report, [threadActionsKey]: {[COMMENT_ID]: comment}});
        await waitForBatchedUpdates();
    });

    it('uses the thread for the clicked comment and keeps that owner through removal', async () => {
        // Given a linked action belongs to the inline transaction thread of the expense.
        const view = render(renderLinkedExpense(COMMENT_ID));
        expect(await screen.findByTestId(THREAD_REPORT_ID)).toBeOnTheScreen();

        // When the action is removed while the route still targets it.
        await act(async () => Onyx.merge(threadActionsKey, {[COMMENT_ID]: null}));

        // Then the guard can evaluate removal against the same owner until the target changes.
        expect(screen.getByTestId(THREAD_REPORT_ID)).toBeOnTheScreen();
        view.rerender(renderLinkedExpense('unrelated-action'));
        expect(await screen.findByTestId('route-report')).toBeOnTheScreen();
    });

    it('waits for thread membership before identifying the action owner', async () => {
        // Given the one-expense report has loaded but the linked action has not been delivered.
        const delayedCommentID = '302';
        render(renderLinkedExpense(delayedCommentID));
        expect(screen.getByTestId('route-report')).toBeOnTheScreen();

        // When the inline thread receives the action.
        const delayedComment = createMock<ReportAction>({reportActionID: delayedCommentID, actionName: CONST.REPORT.ACTIONS.TYPE.ADD_COMMENT});
        await act(async () => Onyx.merge(threadActionsKey, {[delayedCommentID]: delayedComment}));

        // Then consumers can resolve the target against the thread once its ownership is known.
        expect(await screen.findByTestId(THREAD_REPORT_ID)).toBeOnTheScreen();
    });
});
