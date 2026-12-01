/** Resolves the owning thread for linked comments displayed inline in a Spend expense. */
import useOnyx from '@hooks/useOnyx';
import useTransactionThreadReportID from '@hooks/useTransactionThreadReportID';

import getNonEmptyStringOnyxID from '@libs/getNonEmptyStringOnyxID';
import {isOneTransactionReport} from '@libs/ReportUtils';

import ONYXKEYS from '@src/ONYXKEYS';
import {getReportActionByIDSelector} from '@src/selectors/ReportAction';

import type {ReactNode} from 'react';

import React, {createContext, useContext, useState} from 'react';

const LinkedExpenseCommentContext = createContext<string | undefined>(undefined);

type LinkedExpenseCommentProviderProps = {
    reportID?: string;
    reportActionID?: string;
    children: ReactNode;
};

function LinkedExpenseCommentProvider({reportID, reportActionID, children}: LinkedExpenseCommentProviderProps) {
    const expenseReportID = reportActionID ? reportID : undefined;
    const [isSingleExpense] = useOnyx(`${ONYXKEYS.COLLECTION.REPORT}${getNonEmptyStringOnyxID(expenseReportID)}`, {selector: isOneTransactionReport});
    const {effectiveTransactionThreadReportID} = useTransactionThreadReportID(isSingleExpense ? expenseReportID : undefined);
    const [hasThreadAction] = useOnyx(`${ONYXKEYS.COLLECTION.REPORT_ACTIONS}${getNonEmptyStringOnyxID(effectiveTransactionThreadReportID)}`, {
        selector: (actions) => !!getReportActionByIDSelector(actions, reportActionID),
    });
    const [knownTarget, setKnownTarget] = useState<{
        actionID: string;
        ownerID: string;
    }>();

    // Remember the owner if the action is removed while the link is open, so the guard can clear it.
    const isKnownTarget = !!knownTarget && knownTarget.actionID === reportActionID && knownTarget.ownerID === effectiveTransactionThreadReportID;
    const ownerID = reportActionID && (hasThreadAction || isKnownTarget) ? effectiveTransactionThreadReportID : undefined;
    if (ownerID && reportActionID && !isKnownTarget) {
        setKnownTarget({actionID: reportActionID, ownerID});
    } else if (knownTarget && knownTarget.actionID !== reportActionID) {
        setKnownTarget(undefined);
    }

    return <LinkedExpenseCommentContext.Provider value={ownerID}>{children}</LinkedExpenseCommentContext.Provider>;
}

function useLinkedExpenseCommentOwner() {
    return useContext(LinkedExpenseCommentContext);
}

export {LinkedExpenseCommentProvider, useLinkedExpenseCommentOwner};
