import type NavigationMock from '@libs/Navigation/__mocks__/Navigation';
import Navigation, {navigationRef} from '@libs/Navigation/Navigation';
import {navigateToLinkedReportAction} from '@libs/ReportUtils';

import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import type {Report, ReportAction} from '@src/types/onyx';

import Onyx from 'react-native-onyx';

import createMock from '../../utils/createMock';
import waitForBatchedUpdates from '../../utils/waitForBatchedUpdates';

jest.mock('@libs/Navigation/Navigation', () => ({
    ...jest.requireActual<{default: typeof NavigationMock}>('@libs/Navigation/__mocks__/Navigation'),
    __esModule: true,
    navigationRef: {current: null},
}));
jest.mock('@expensify/react-native-hybrid-app', () => ({isHybridApp: () => false}));

const expenseReport = createMock<Report>({
    reportID: '101',
    type: CONST.REPORT.TYPE.EXPENSE,
    transactionCount: 1,
});
const thread = createMock<Report>({
    reportID: '102',
    parentReportID: expenseReport.reportID,
    parentReportActionID: '301',
});
const comment = createMock<ReportAction>({
    reportActionID: '302',
    actionName: CONST.REPORT.ACTIONS.TYPE.ADD_COMMENT,
    childReportID: '103',
});
const transactionID = '401';
const expenseMessage = {
    type: CONST.IOU.REPORT_ACTION_TYPE.CREATE,
    html: 'USD 1.07 expense',
    text: 'USD 1.07 expense',
    IOUReportID: expenseReport.reportID,
    IOUTransactionID: transactionID,
    amount: 107,
    currency: 'USD',
};
const expenseAction = createMock<ReportAction<typeof CONST.REPORT.ACTIONS.TYPE.IOU>>({
    reportActionID: '301',
    actionName: CONST.REPORT.ACTIONS.TYPE.IOU,
    childReportID: thread.reportID,
    message: expenseMessage,
});
const modalKey = 'report-modal';
const spendBackTo = `search?q=${encodeURIComponent('type:expense')}&searchKey=expenses`;

type PanelRoute = {
    key: string;
    name: string;
    params: {
        reportID: string;
        anchorTransactionID?: string;
        backTo?: string;
        reportActionID?: string;
    };
};
const expenseRoute: PanelRoute = {
    key: 'expense-detail',
    name: SCREENS.RIGHT_MODAL.SEARCH_REPORT,
    params: {
        reportID: expenseReport.reportID,
        anchorTransactionID: transactionID,
        backTo: spendBackTo,
    },
};
const replyRoute: PanelRoute = {
    key: 'reply-thread',
    name: SCREENS.RIGHT_MODAL.SEARCH_REPORT,
    params: {reportID: '103'},
};

function openReplyFrom(route: PanelRoute) {
    const routes = [{...route, params: {...route.params}}, replyRoute];
    const state = {
        routes: [
            {
                name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
                state: {key: modalKey, index: 1, routes},
            },
        ],
    };
    navigationRef.current = createMock<NonNullable<typeof navigationRef.current>>({getRootState: jest.fn().mockReturnValue(state)});
    jest.mocked(Navigation.goBack).mockImplementation(() => {
        routes.pop();
    });
    jest.mocked(Navigation.setParams).mockImplementation((params, routeKey) => {
        const target = routes.find((entry) => entry.key === routeKey);
        if (target) {
            Object.assign(target.params, params);
        }
    });
    jest.mocked(Navigation.navigate).mockImplementation(() => {
        routes.push({
            key: 'linked-comment',
            name: SCREENS.RIGHT_MODAL.SEARCH_REPORT,
            params: {
                reportID: thread.reportID,
                reportActionID: comment.reportActionID,
            },
        });
    });
    return routes;
}

describe('navigateToLinkedReportAction from Spend', () => {
    beforeAll(() => Onyx.init({keys: ONYXKEYS}));

    beforeEach(async () => {
        jest.clearAllMocks();
        await Onyx.multiSet({
            [`${ONYXKEYS.COLLECTION.REPORT}${expenseReport.reportID}`]: expenseReport,
            [`${ONYXKEYS.COLLECTION.REPORT}${thread.reportID}`]: thread,
            [`${ONYXKEYS.COLLECTION.REPORT_ACTIONS}${expenseReport.reportID}`]: {
                [expenseAction.reportActionID]: expenseAction,
            },
        });
        await waitForBatchedUpdates();
    });

    afterEach(async () => {
        navigationRef.current = null;
        await Onyx.set(`${ONYXKEYS.COLLECTION.REPORT_ACTIONS}${expenseReport.reportID}`, null);
        await waitForBatchedUpdates();
    });

    it('returns to the same Spend expense list after clicking the parent comment and pressing Back', () => {
        // Given the reply is above the expense detail, whose inline comment belongs to the transaction thread.
        const panels = openReplyFrom(expenseRoute);

        // When the parent comment is selected and the header performs its one-level Back action.
        navigateToLinkedReportAction({report: thread, reportAction: comment}, true, true, false);
        const panelBeforeBack = panels.at(-1);
        Navigation.goBack();

        // Then Back dismisses the last panel and the original expense route retained its comment, expense and list targets.
        expect(panels.map((panel) => panel.params.reportID)).toEqual([]);
        expect(panelBeforeBack).toEqual({
            ...expenseRoute,
            params: {
                ...expenseRoute.params,
                reportActionID: comment.reportActionID,
            },
        });
        expect(Navigation.setParams).toHaveBeenCalledWith({reportActionID: comment.reportActionID}, expenseRoute.key, modalKey);
        expect(Navigation.navigate).not.toHaveBeenCalled();
    });

    it('matches the expense-creation action when an approval references the same expense', async () => {
        // Given an earlier approval action references the transaction and has a separate thread.
        const approvalAction = {
            ...expenseAction,
            reportActionID: '300',
            childReportID: '104',
            message: {...expenseMessage, type: CONST.IOU.REPORT_ACTION_TYPE.APPROVE},
        };
        await Onyx.merge(`${ONYXKEYS.COLLECTION.REPORT_ACTIONS}${expenseReport.reportID}`, {[approvalAction.reportActionID]: approvalAction});
        await waitForBatchedUpdates();
        const panels = openReplyFrom(expenseRoute);

        // When the parent comment belongs to the thread of the expense-creation action.
        navigateToLinkedReportAction({report: thread, reportAction: comment}, true, true, false);

        // Then the expense screen is the matching destination, regardless of the earlier reference.
        expect(panels.map((panel) => panel.params.reportID)).toEqual([expenseReport.reportID]);
        expect(panels.at(-1)?.params.reportActionID).toBe(comment.reportActionID);
    });

    it('reuses the directly opened transaction thread', () => {
        // Given Spend opened an expense from a multi-expense report directly on its transaction thread.
        const panels = openReplyFrom({
            ...expenseRoute,
            params: {...expenseRoute.params, reportID: thread.reportID},
        });

        // When the parent comment belongs to the route directly below.
        navigateToLinkedReportAction({report: thread, reportAction: comment}, true, true, false);

        // Then the existing exact-report match returns to the transaction thread with the comment selected.
        expect(panels.map((panel) => panel.params.reportID)).toEqual([thread.reportID]);
        expect(panels.at(-1)?.params.reportActionID).toBe(comment.reportActionID);
    });

    it.each([SCREENS.RIGHT_MODAL.SEARCH_MONEY_REQUEST_REPORT, SCREENS.RIGHT_MODAL.EXPENSE_REPORT])('keeps %s on its existing route', (name) => {
        // Given Spend Reports or Home opened a report page rather than an expense row.
        const panels = openReplyFrom({...expenseRoute, name});

        // When the child thread links to a comment owned by the transaction thread.
        navigateToLinkedReportAction({report: thread, reportAction: comment}, true, true, false);

        // Then linked navigation leaves the report page and its parameters intact.
        expect(panels[0]).toEqual({...expenseRoute, name});
        expect(Navigation.setParams).not.toHaveBeenCalled();
        expect(Navigation.navigate).toHaveBeenCalledWith(
            ROUTES.SEARCH_REPORT.getRoute({
                reportID: thread.reportID,
                reportActionID: comment.reportActionID,
                backTo: SCREENS.RIGHT_MODAL.SEARCH_REPORT,
            }),
        );
    });

    it('does not reuse a multi-expense report with only one cached expense', async () => {
        // Given the report has multiple expenses but only one cached expense action so far.
        await Onyx.merge(`${ONYXKEYS.COLLECTION.REPORT}${expenseReport.reportID}`, {
            transactionCount: 2,
        });
        await waitForBatchedUpdates();
        openReplyFrom(expenseRoute);

        // When opening the parent comment.
        navigateToLinkedReportAction({report: thread, reportAction: comment}, true, true, false);

        // Then incomplete cache data cannot trigger expense-route reuse.
        expect(Navigation.setParams).not.toHaveBeenCalled();
        expect(Navigation.navigate).toHaveBeenCalledTimes(1);
    });

    it('does not apply the target to a different expense anchor', () => {
        // Given the route below is anchored to another expense.
        openReplyFrom({
            ...expenseRoute,
            params: {...expenseRoute.params, anchorTransactionID: '499'},
        });

        // When opening the parent comment.
        navigateToLinkedReportAction({report: thread, reportAction: comment}, true, true, false);

        // Then the route keeps its own expense context and linked navigation follows the normal path.
        expect(Navigation.setParams).not.toHaveBeenCalled();
        expect(Navigation.navigate).toHaveBeenCalledTimes(1);
    });
});
