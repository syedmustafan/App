import type {PlatformStackScreenProps} from '@libs/Navigation/PlatformStackNavigation/types';
import type {RightModalNavigatorParamList} from '@libs/Navigation/types';

import SCREENS from '@src/SCREENS';

import React from 'react';

import {LinkedExpenseCommentProvider} from './LinkedExpenseCommentContext';
import ReportScreen from './ReportScreen';

type PageProps = PlatformStackScreenProps<RightModalNavigatorParamList, typeof SCREENS.RIGHT_MODAL.SEARCH_REPORT>;

// When switching search reports using arrows SET_PARAMS action is performed, but it's necessary to remount the whole component after changing the reportID due to the hooks dependencies.
// It's suggested to refactor hooks in ReportScreen to remove this file and perform SET_PARAMS without the report screen remount.
export default function RHPReportScreen({route, navigation}: PageProps) {
    const reportID = route.params?.reportID;
    const reportScreen = (
        <ReportScreen
            key={reportID}
            route={route}
            navigation={navigation}
        />
    );
    if (route.name !== SCREENS.RIGHT_MODAL.SEARCH_REPORT || !route.params?.anchorTransactionID) {
        return reportScreen;
    }
    return (
        <LinkedExpenseCommentProvider
            key={reportID}
            reportID={reportID}
            reportActionID={route.params.reportActionID}
        >
            {reportScreen}
        </LinkedExpenseCommentProvider>
    );
}
