import {saveCurrentPathForRestore} from '@libs/actions/App';
import toggleTestToolsModal from '@libs/actions/TestTool';
import getAdaptedStateFromPath from '@libs/Navigation/helpers/getAdaptedStateFromPath';
import Navigation, {navigationRef} from '@libs/Navigation/Navigation';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';

import type {NavigationState} from '@react-navigation/native';

import Onyx from 'react-native-onyx';

import getOnyxValue from '../utils/getOnyxValue';
import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';

const FILTERED_REPORTS_PATH = `/${ROUTES.SEARCH_ROOT.getRoute({query: 'type:expense-report status:outstanding', searchKey: CONST.SEARCH.SEARCH_KEYS.REPORTS})}`;

function mockRootState(state: NavigationState) {
    jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    jest.spyOn(navigationRef, 'getRootState').mockReturnValue(state);
}

describe('saveCurrentPathForRestore', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
    });

    beforeEach(async () => {
        jest.restoreAllMocks();
        await Onyx.clear();
        await Onyx.set(ONYXKEYS.LAST_VISITED_PATH, '/search?q=status:outstanding');
        await Onyx.set(ONYXKEYS.SESSION, {authToken: 'token', accountID: 1, email: 'test@example.com'});
        await waitForBatchedUpdates();
    });

    it('keeps the page a forced re-auth kept when the sign in page backgrounds behind the SAML browser', async () => {
        await Onyx.set(ONYXKEYS.SESSION, null);
        await waitForBatchedUpdates();
        // The navigator only ever reads routes and names, so a partial state stands in for a rehydrated one.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion
        mockRootState(getAdaptedStateFromPath('/inbox' as Route) as unknown as NavigationState);

        saveCurrentPathForRestore();
        await waitForBatchedUpdates();

        expect(await getOnyxValue(ONYXKEYS.LAST_VISITED_PATH)).toBe('/search?q=status:outstanding');
    });

    it('keeps the page a forced re-auth kept when the app backgrounds on the transition screen', async () => {
        mockRootState({
            key: 'root',
            index: 0,
            routeNames: [SCREENS.TRANSITION_BETWEEN_APPS],
            routes: [{key: 'transition', name: SCREENS.TRANSITION_BETWEEN_APPS, params: {shortLivedAuthToken: 'abc123', isSAML: true}}],
            stale: false,
            type: 'stack',
        });

        saveCurrentPathForRestore();
        await waitForBatchedUpdates();

        expect(await getOnyxValue(ONYXKEYS.LAST_VISITED_PATH)).toBe('/search?q=status:outstanding');
    });

    it('still saves a normal page when the app backgrounds', async () => {
        // The navigator only ever reads routes and names, so a partial state stands in for a rehydrated one.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion
        mockRootState(getAdaptedStateFromPath('/settings/profile' as Route) as unknown as NavigationState);

        saveCurrentPathForRestore();
        await waitForBatchedUpdates();

        expect(await getOnyxValue(ONYXKEYS.LAST_VISITED_PATH)).toBe('/settings/profile');
    });

    it.each([ROUTES.TEST_TOOLS_MODAL, ROUTES.TEST_TOOLS_SERVER])('keeps the filtered Reports URL when $route is in the foreground', async (route) => {
        // Given Test Tools is open over a filtered Reports view
        await Onyx.set(ONYXKEYS.LAST_VISITED_PATH, FILTERED_REPORTS_PATH);
        // The navigator only needs the routes in the adapted state.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion
        mockRootState(getAdaptedStateFromPath(route.getRoute(FILTERED_REPORTS_PATH)) as unknown as NavigationState);

        // When the browser backgrounds before reauthentication finishes
        saveCurrentPathForRestore();
        await waitForBatchedUpdates();

        // Then the shortcut modal cannot overwrite the return destination
        expect(await getOnyxValue(ONYXKEYS.LAST_VISITED_PATH)).toBe(FILTERED_REPORTS_PATH);
    });

    it('captures the exact Reports URL before Test Tools opens over a cold deep link', async () => {
        // Given the browser opened a filtered Reports URL without a navigation state change
        await Onyx.set(ONYXKEYS.LAST_VISITED_PATH, '/home');
        // The navigator only needs the routes in the adapted state.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion
        mockRootState(getAdaptedStateFromPath(FILTERED_REPORTS_PATH) as unknown as NavigationState);
        jest.spyOn(Navigation, 'navigate').mockImplementation(() => {});

        // When the tester opens Test Tools using the shortcut
        jest.useFakeTimers();
        try {
            toggleTestToolsModal();
            jest.runOnlyPendingTimers();
        } finally {
            jest.useRealTimers();
        }
        await waitForBatchedUpdates();

        // Then the real URL and query are available for forced SAML sign-on
        expect(Navigation.navigate).toHaveBeenCalled();
        expect(await getOnyxValue(ONYXKEYS.LAST_VISITED_PATH)).toBe(FILTERED_REPORTS_PATH);
    });
});
