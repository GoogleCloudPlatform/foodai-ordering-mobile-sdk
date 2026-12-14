// Copyright 2026 Google LLC
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

type Listener = (payload: unknown) => void | Promise<void>;

interface MockNativeModule {
  initialize: jest.Mock<Promise<void>, [unknown]>;
  respondToAuthTokenRequest: jest.Mock<void, [string, unknown]>;
  respondToFinalizeOrder: jest.Mock<void, [string, unknown]>;
  respondToSubmitOrder: jest.Mock<void, [string, unknown]>;
  respondToOrderPrices: jest.Mock<void, [string, unknown]>;
  respondToOrderStatus: jest.Mock<void, [string, unknown]>;
  respondToLoyalty: jest.Mock<void, [string, unknown]>;
  respondToValidateDeliveryAddress: jest.Mock<void, [string, unknown]>;
  rejectDelegateRequest: jest.Mock<void, [string, string]>;
  requestMicrophonePermission: jest.Mock<Promise<boolean>, []>;
  startSession: jest.Mock<Promise<string>, [unknown]>;
  sendText: jest.Mock<Promise<void>, [string]>;
  updateOrderState: jest.Mock<Promise<void>, [unknown]>;
  sendCustomizedInput: jest.Mock<Promise<void>, [unknown]>;
  pauseMicrophone: jest.Mock<Promise<void>, []>;
  resumeMicrophone: jest.Mock<Promise<void>, []>;
  endSession: jest.Mock<Promise<void>, [boolean]>;
  release: jest.Mock<Promise<void>, []>;
  __emit: (emitterName: string, payload: unknown) => Promise<void>;
  __listenerCount: (emitterName: string) => number;
  __resetAll: () => void;
}

interface MockPermissionsAndroid {
  PERMISSIONS: { RECORD_AUDIO: string };
  RESULTS: { GRANTED: string; DENIED: string; NEVER_ASK_AGAIN: string };
  check: jest.Mock<Promise<boolean>, [string]>;
  request: jest.Mock<Promise<string>, [string]>;
}

jest.mock('react-native', () => ({
  Platform: {
    OS: 'ios',
  },
  PermissionsAndroid: {
    PERMISSIONS: {
      RECORD_AUDIO: 'android.permission.RECORD_AUDIO',
    },
    RESULTS: {
      GRANTED: 'granted',
      DENIED: 'denied',
      NEVER_ASK_AGAIN: 'never_ask_again',
    },
    check: jest.fn().mockResolvedValue(false),
    request: jest.fn().mockResolvedValue('granted'),
  },
}));

jest.mock('../NativeFoodOrdering', () => {
  const emitterNames = [
    'onSessionStarted',
    'onOrderUpdate',
    'onSessionEnded',
    'onTurnCompleted',
    'onError',
    'onSpeechRecognition',
    'onAgentText',
    'onSuggestedOptions',
    'onRecommendedOrders',
    'onAgentEvent',
    'onInterruptionSignal',
    'onSessionLifecycle',
    'onAudioLevel',
    'onAuthTokenRequested',
    'onFinalizeOrderRequested',
    'onSubmitOrderRequested',
    'onOrderPricesRequested',
    'onOrderStatusRequested',
    'onLoyaltyRequested',
    'onValidateDeliveryAddressRequested',
  ] as const;

  const listenerBuckets = new Map<string, Set<Listener>>();
  for (const name of emitterNames) {
    listenerBuckets.set(name, new Set<Listener>());
  }

  const emitters: Record<
    string,
    (listener: Listener) => { remove: () => void }
  > = {};
  for (const name of emitterNames) {
    emitters[name] = (listener: Listener) => {
      const bucket = listenerBuckets.get(name)!;
      bucket.add(listener);
      return {
        remove: () => {
          bucket.delete(listener);
        },
      };
    };
  }

  const mockModule: Record<string, unknown> = {
    ...emitters,
    initialize: jest.fn().mockResolvedValue(undefined),
    respondToAuthTokenRequest: jest.fn(),
    respondToFinalizeOrder: jest.fn(),
    respondToSubmitOrder: jest.fn(),
    respondToOrderPrices: jest.fn(),
    respondToOrderStatus: jest.fn(),
    respondToLoyalty: jest.fn(),
    respondToValidateDeliveryAddress: jest.fn(),
    rejectDelegateRequest: jest.fn(),
    requestMicrophonePermission: jest.fn().mockResolvedValue(true),
    startSession: jest.fn().mockResolvedValue('mock-session-070'),
    sendText: jest.fn().mockResolvedValue(undefined),
    updateOrderState: jest.fn().mockResolvedValue(undefined),
    sendCustomizedInput: jest.fn().mockResolvedValue(undefined),
    pauseMicrophone: jest.fn().mockResolvedValue(undefined),
    resumeMicrophone: jest.fn().mockResolvedValue(undefined),
    endSession: jest.fn().mockResolvedValue(undefined),
    release: jest.fn().mockResolvedValue(undefined),
    __emit: async (emitterName: string, payload: unknown) => {
      const bucket = listenerBuckets.get(emitterName);
      if (!bucket) {
        throw new Error(`Unknown mock emitter: ${emitterName}`);
      }
      for (const listener of Array.from(bucket)) {
        await listener(payload);
      }
    },
    __listenerCount: (emitterName: string) =>
      listenerBuckets.get(emitterName)?.size ?? 0,
    __resetAll: () => {
      for (const bucket of listenerBuckets.values()) {
        bucket.clear();
      }
      jest.clearAllMocks();
    },
  };

  return {
    __esModule: true,
    default: mockModule,
  };
});

import { PermissionsAndroid, Platform } from 'react-native';
import {
  FoodOrderingClient,
  NativeFoodOrdering,
  type AgentEventPayload,
  type FoodOrderingServiceEvent,
  type LoyaltyRequest,
  type OrderUpdateEvent,
  type SessionEndedEvent,
  type SuggestedOptionsEvent,
  type ValidateDeliveryAddressRequest,
} from '../index';

const mockNative = NativeFoodOrdering as unknown as MockNativeModule;
const mockPermissionsAndroid =
  PermissionsAndroid as unknown as MockPermissionsAndroid;
const mockPlatform = Platform as { OS: string };

describe('FoodOrderingClient (0.7.0)', () => {
  let client: FoodOrderingClient;

  beforeEach(() => {
    mockNative.__resetAll();
    mockPlatform.OS = 'ios';
    mockPermissionsAndroid.check.mockResolvedValue(false);
    mockPermissionsAndroid.request.mockResolvedValue('granted');
    client = new FoodOrderingClient();
  });

  afterEach(async () => {
    await client.release();
  });

  it('normalizes 0.7.0 initialize and startSession payloads, timestamps, featureGates alias, and opaque maps', async () => {
    await client.initialize({
      gcpProjectName: 'demo-project',
      location: 'global',
      brand: 'demo-brand',
    });

    expect(mockNative.initialize).toHaveBeenCalledWith({
      gcpProjectName: 'demo-project',
      location: 'global',
      brand: 'demo-brand',
    });

    // Starting a session before registering a delegate rejects clearly
    await expect(
      client.startSession({ storeId: 'store-42' })
    ).rejects.toThrow(/FoodOrderingDelegate with handleAuthTokenRequest/);

    // Register a delegate with handleAuthTokenRequest and startSession
    client.setDelegate({
      handleAuthTokenRequest: async () => 'token-456',
    });

    const sessionId = await client.startSession({
      storeId: 'store-42',
      userInfo: {
        preferredName: 'Sam',
        location: {
          coordinates: { latitude: 37.422, longitude: -122.084 },
          captureTime: { seconds: 1762272000.9 },
        },
      },
      featureGates: {
        storeSelectionEnabled: true,
        offersAndLoyaltyEnabled: true,
      },
      initialOrder: {
        items: [],
        fulfillment: {
          fulfillmentMethod: 'FULFILLMENT_METHOD_DRIVE_THRU',
          createTime: { seconds: 1762272001 },
          targetFulfillmentTime: { seconds: 1762272600, nanos: 500 },
        },
        customIntegrationAttributes: {
          // Opaque partner keys named `seconds` or `units` must NOT be mutated
          seconds: 99,
          units: 'raw-partner-string',
        },
      },
    });

    expect(sessionId).toBe('mock-session-070');
    expect(mockNative.startSession).toHaveBeenCalledWith({
      storeId: 'store-42',
      userInfo: {
        preferredName: 'Sam',
        location: {
          coordinates: { latitude: 37.422, longitude: -122.084 },
          captureTime: { seconds: 1762272000, nanos: 0 },
        },
      },
      featureGate: {
        storeSelectionEnabled: true,
        offersAndLoyaltyEnabled: true,
      },
      initialOrder: {
        items: [],
        fulfillment: {
          fulfillmentMethod: 'FULFILLMENT_METHOD_DRIVE_THRU',
          createTime: { seconds: 1762272001, nanos: 0 },
          targetFulfillmentTime: { seconds: 1762272600, nanos: 500 },
        },
        customIntegrationAttributes: {
          seconds: 99,
          units: 'raw-partner-string',
        },
      },
    });

    // Also verify sendCustomizedInput preserves parameters without injecting nanos
    await client.sendCustomizedInput({
      parameters: { seconds: '15', lane: '2' },
    });
    expect(mockNative.sendCustomizedInput).toHaveBeenCalledWith({
      seconds: '15',
      lane: '2',
    });
  });

  it('delivers discriminated AgentEvent union variants (STORE_CHANGE, RESTART_ORDER, UNKNOWN)', async () => {
    const received: AgentEventPayload[] = [];
    const delegateEvents: FoodOrderingServiceEvent[] = [];

    client.setDelegate({
      handleAuthTokenRequest: async () => 'tok',
      handleEvent: (event) => delegateEvents.push(event),
    });
    client.onAgentEvent((payload) => received.push(payload));

    await mockNative.__emit('onAgentEvent', {
      sessionId: 'sess-1',
      agentEvent: {
        type: 'STORE_CHANGE',
        store: 'projects/demo/locations/global/stores/store-99',
      },
    });
    await mockNative.__emit('onAgentEvent', {
      sessionId: 'sess-1',
      agentEvent: {
        type: 'RESTART_ORDER',
        confirmationStep: true,
      },
    });
    await mockNative.__emit('onAgentEvent', {
      sessionId: 'sess-1',
      agentEvent: {
        type: 'UNKNOWN',
      },
    });

    expect(received).toEqual([
      {
        sessionId: 'sess-1',
        agentEvent: {
          type: 'STORE_CHANGE',
          store: 'projects/demo/locations/global/stores/store-99',
        },
      },
      {
        sessionId: 'sess-1',
        agentEvent: {
          type: 'RESTART_ORDER',
          confirmationStep: true,
        },
      },
      {
        sessionId: 'sess-1',
        agentEvent: {
          type: 'UNKNOWN',
        },
      },
    ]);
    expect(delegateEvents).toHaveLength(3);
    expect(delegateEvents[0]).toEqual({
      type: 'agentEvent',
      sessionId: 'sess-1',
      agentEvent: {
        type: 'STORE_CHANGE',
        store: 'projects/demo/locations/global/stores/store-99',
      },
    });
  });

  it('delivers REQUESTED_STORE_SELECTION, UNKNOWN, and promotes endSession.storeSchedule on sessionEnded', async () => {
    const endedEvents: SessionEndedEvent[] = [];
    client.onSessionEnded((payload) => endedEvents.push(payload));

    await mockNative.__emit('onSessionEnded', {
      sessionId: 'sess-1',
      endSession: {
        type: 'REQUESTED_STORE_SELECTION',
        reason: 'Customer asked to switch location on screen.',
      },
    });

    await mockNative.__emit('onSessionEnded', {
      sessionId: 'sess-1',
      endSession: {
        type: 'STORE_CLOSED',
        reason: 'Store closed.',
        storeSchedule: {
          days: ['MONDAY', 'TUESDAY', 'UNKNOWN'],
          timeRanges: [
            {
              startTime: { hours: 7, minutes: 0 },
              endTime: { hours: 22, minutes: 0 },
            },
          ],
        },
      },
    });

    await mockNative.__emit('onSessionEnded', {
      sessionId: 'sess-1',
      endSession: {
        type: 'UNKNOWN',
        reason: 'Unrecognized server enum value.',
      },
    });

    expect(endedEvents[0]?.endSession.type).toBe('REQUESTED_STORE_SELECTION');
    expect(endedEvents[1]?.endSession.type).toBe('STORE_CLOSED');
    expect(endedEvents[1]?.storeSchedule?.days).toEqual([
      'MONDAY',
      'TUESDAY',
      'UNKNOWN',
    ]);
    expect(endedEvents[1]?.endSession.storeSchedule?.days).toEqual([
      'MONDAY',
      'TUESDAY',
      'UNKNOWN',
    ]);
    expect(endedEvents[2]?.endSession.type).toBe('UNKNOWN');
  });

  it('normalizes iOS string Money/LoyaltyAmount units and SuggestedOffers / OrderPriceInfo.tip payloads', async () => {
    const suggestedEvents: SuggestedOptionsEvent[] = [];
    const orderUpdates: OrderUpdateEvent[] = [];

    client.onSuggestedOptions((payload) => suggestedEvents.push(payload));
    client.onOrderUpdate((payload) => orderUpdates.push(payload));

    // Simulate iOS Codable string-encoded Money.units & LoyaltyAmount.units
    await mockNative.__emit('onSuggestedOptions', {
      sessionId: 'sess-2',
      suggestedOptions: {
        suggestedOffers: {
          offers: [
            {
              loyaltyReward: {
                rewardId: 'rew-drink',
                displayName: 'Free Medium Drink',
                redemptionCost: { units: '250' },
                description: 'Redeem 250 pts',
                expireTime: { seconds: '1893456000', nanos: 0 },
                customIntegrationAttributes: { units: 'keep-as-string' },
              },
            },
            {
              discount: {
                name: 'discounts/save20',
                displayName: '20% Off',
                type: 'PERCENT_OFF',
                scope: 'ORDER',
                percent: 20,
                maxDiscountValue: {
                  currencyCode: 'USD',
                  units: '5',
                  nanos: 0,
                },
                autoApply: false,
                description: 'Save up to $5',
                customIntegrationAttributes: {
                  promoCode: 'SAVE20',
                  units: 'keep-discount-units-as-string',
                },
              },
            },
            {},
          ],
        },
      },
    });

    await mockNative.__emit('onOrderUpdate', {
      sessionId: 'sess-2',
      updatedOrderState: {
        items: [],
        changed: true,
        status: 'UNKNOWN',
        detailedMessage: '',
      },
      order: {
        items: [],
        priceInfo: {
          subtotalPrice: { currencyCode: 'USD', units: '10', nanos: 990000000 },
          tip: { currencyCode: 'USD', units: '2', nanos: 500000000 },
          totalPrice: { currencyCode: 'USD', units: '13', nanos: 490000000 },
        },
      },
    });

    const offers =
      suggestedEvents[0]?.suggestedOptions.suggestedOffers?.offers ?? [];
    expect(offers).toHaveLength(3);

    const firstOffer = offers[0];
    if (firstOffer && 'loyaltyReward' in firstOffer && firstOffer.loyaltyReward) {
      expect(firstOffer.loyaltyReward.redemptionCost?.units).toBe(250);
      expect(firstOffer.loyaltyReward.expireTime?.seconds).toBe(1893456000);
      expect(
        firstOffer.loyaltyReward.customIntegrationAttributes?.units
      ).toBe('keep-as-string');
    } else {
      throw new Error('Expected loyaltyReward offer variant');
    }

    const secondOffer = offers[1];
    if (secondOffer && 'discount' in secondOffer && secondOffer.discount) {
      expect(secondOffer.discount.maxDiscountValue?.units).toBe(5);
      expect(secondOffer.discount.type).toBe('PERCENT_OFF');
      expect(secondOffer.discount.customIntegrationAttributes).toEqual({
        promoCode: 'SAVE20',
        units: 'keep-discount-units-as-string',
      });
    } else {
      throw new Error('Expected discount offer variant');
    }

    expect(offers[2]).toEqual({});
    expect(orderUpdates[0]?.updatedOrderState.status).toBe('UNKNOWN');
    expect(orderUpdates[0]?.order?.priceInfo?.tip).toEqual({
      currencyCode: 'USD',
      units: 2,
      nanos: 500000000,
    });
  });

  it('bridges handleLoyalty round-trips for member lookup, guest {}, omitted handler, mid-session setDelegate, and thrown errors', async () => {
    await client.initialize({
      gcpProjectName: 'demo-project',
      location: 'global',
      brand: 'demo-brand',
    });

    // 1. Start session with a delegate that has NO handleLoyalty -> responds immediately with { __unhandled: true }
    client.setDelegate({
      handleAuthTokenRequest: async () => 'tok',
    });
    await client.startSession({ storeId: 'store-42' });

    await mockNative.__emit('onLoyaltyRequested', {
      requestId: 'req-unhandled',
      request: {
        category: 'LOYALTY_ACTION_CATEGORY_IDENTIFY_CUSTOMER',
        phoneNumber: '+15550100001',
      },
    });
    expect(mockNative.respondToLoyalty).toHaveBeenLastCalledWith(
      'req-unhandled',
      { __unhandled: true }
    );

    // 2. Mid-session setDelegate({ handleLoyalty }) takes effect immediately for the active session
    const receivedRequests: LoyaltyRequest[] = [];
    client.setDelegate({
      handleAuthTokenRequest: async () => 'tok',
      handleLoyalty: async (request) => {
        receivedRequests.push(request);
        if (request.phoneNumber === '+15550000000') {
          return {};
        }
        if (request.code === 'THROW_ERR') {
          throw new Error('CRM backend timeout');
        }
        return {
          category: request.category,
          loyaltyMetadata: {
            customer: {
              name: 'Alex',
              loyaltyAmount: { units: 500 },
            },
            availableRewards: [
              {
                rewardId: 'rew-100',
                displayName: 'Free Slush',
                expireTime: { seconds: 1893456000 },
              },
            ],
          },
          clientExecutionStatus: {
            httpStatusCode: 200,
            rejectionReason: 'REJECTION_REASON_UNSPECIFIED',
          },
        };
      },
    });

    await mockNative.__emit('onLoyaltyRequested', {
      requestId: 'req-member',
      request: {
        category: 'LOYALTY_ACTION_CATEGORY_REDEEM_POINTS',
        loyaltyAmount: { units: '250' },
      },
    });
    expect(receivedRequests[0]?.loyaltyAmount?.units).toBe(250);
    expect(mockNative.respondToLoyalty).toHaveBeenLastCalledWith('req-member', {
      category: 'LOYALTY_ACTION_CATEGORY_REDEEM_POINTS',
      loyaltyMetadata: {
        customer: {
          name: 'Alex',
          loyaltyAmount: { units: 500 },
        },
        availableRewards: [
          {
            rewardId: 'rew-100',
            displayName: 'Free Slush',
            expireTime: { seconds: 1893456000, nanos: 0 },
          },
        ],
      },
      clientExecutionStatus: {
        httpStatusCode: 200,
        rejectionReason: 'REJECTION_REASON_UNSPECIFIED',
      },
    });

    // 3. Guest empty {} response
    await mockNative.__emit('onLoyaltyRequested', {
      requestId: 'req-guest',
      request: {
        category: 'LOYALTY_ACTION_CATEGORY_IDENTIFY_CUSTOMER',
        phoneNumber: '+15550000000',
      },
    });
    expect(mockNative.respondToLoyalty).toHaveBeenLastCalledWith(
      'req-guest',
      {}
    );

    // 4. Thrown error -> { __error: true, errorMessage }
    await mockNative.__emit('onLoyaltyRequested', {
      requestId: 'req-error',
      request: {
        category: 'LOYALTY_ACTION_CATEGORY_ADD_CODE',
        code: 'THROW_ERR',
      },
    });
    expect(mockNative.respondToLoyalty).toHaveBeenLastCalledWith('req-error', {
      __error: true,
      errorMessage: 'CRM backend timeout',
    });
  });

  it('normalizes 0.7.0 handleFinalizeOrder and handleSubmitOrder Duration/Money responses', async () => {
    client.setDelegate({
      handleAuthTokenRequest: async () => 'tok',
      handleFinalizeOrder: async () => ({
        paymentFlowEnabled: true,
        totalAmountDue: { currencyCode: 'USD', units: 8, nanos: 500000000 },
        orderPriceInfo: {
          tip: { currencyCode: 'USD', units: 1, nanos: 500000000 },
        },
      }),
      handleSubmitOrder: async () => ({
        success: true,
        externalOrderId: 'POS-9001',
        estimatedReadyDuration: { seconds: 420 },
      }),
    });

    await mockNative.__emit('onFinalizeOrderRequested', {
      requestId: 'fin-1',
      request: {},
    });
    expect(mockNative.respondToFinalizeOrder).toHaveBeenCalledWith('fin-1', {
      paymentFlowEnabled: true,
      totalAmountDue: { currencyCode: 'USD', units: 8, nanos: 500000000 },
      orderPriceInfo: {
        tip: { currencyCode: 'USD', units: 1, nanos: 500000000 },
      },
    });

    await mockNative.__emit('onSubmitOrderRequested', {
      requestId: 'sub-1',
      request: {},
    });
    expect(mockNative.respondToSubmitOrder).toHaveBeenCalledWith('sub-1', {
      success: true,
      externalOrderId: 'POS-9001',
      estimatedReadyDuration: { seconds: 420, nanos: 0 },
    });
  });

  it('enforces delegate-only auth token fetching and rejects missing, blank, or throwing callbacks', async () => {
    expect('setAuthToken' in client).toBe(false);
    expect('setAuthTokenProvider' in client).toBe(false);
    expect('simulateDebugEvent' in client).toBe(false);

    expect(() =>
      client.setDelegate({} as unknown as Parameters<typeof client.setDelegate>[0])
    ).toThrow(/handleAuthTokenRequest is required/);

    await client.initialize({
      gcpProjectName: 'demo-project',
      location: 'global',
      brand: 'demo-brand',
    });

    // Missing delegate rejects onAuthTokenRequested clearly
    await mockNative.__emit('onAuthTokenRequested', {
      requestId: 'auth-missing',
      request: {},
    });
    expect(mockNative.rejectDelegateRequest).toHaveBeenLastCalledWith(
      'auth-missing',
      expect.stringContaining('No FoodOrderingDelegate registered')
    );

    // Valid delegate returning structured token + expiry
    client.setDelegate({
      handleAuthTokenRequest: async () => ({
        token: 'bearer-070',
        expiry: '2026-11-06T23:00:00Z',
      }),
    });
    await mockNative.__emit('onAuthTokenRequested', {
      requestId: 'auth-ok',
      request: {},
    });
    expect(mockNative.respondToAuthTokenRequest).toHaveBeenCalledWith(
      'auth-ok',
      {
        token: 'bearer-070',
        expiry: '2026-11-06T23:00:00Z',
      }
    );

    // Blank token rejected
    client.setDelegate({
      handleAuthTokenRequest: async () => '   ',
    });
    await mockNative.__emit('onAuthTokenRequested', {
      requestId: 'auth-blank',
      request: {},
    });
    expect(mockNative.rejectDelegateRequest).toHaveBeenLastCalledWith(
      'auth-blank',
      'handleAuthTokenRequest returned an empty auth token.'
    );
  });

  it('requests microphone permission via PermissionsAndroid on Android and NativeFoodOrdering on iOS', async () => {
    // 1. iOS delegates directly to NativeFoodOrdering.requestMicrophonePermission()
    mockPlatform.OS = 'ios';
    mockNative.requestMicrophonePermission.mockResolvedValueOnce(true);

    await expect(client.requestMicrophonePermission()).resolves.toBe(true);
    expect(mockNative.requestMicrophonePermission).toHaveBeenCalledTimes(1);
    expect(mockPermissionsAndroid.check).not.toHaveBeenCalled();
    expect(mockPermissionsAndroid.request).not.toHaveBeenCalled();

    // 2. Android when permission is already granted skips PermissionsAndroid.request
    mockNative.__resetAll();
    mockPlatform.OS = 'android';
    mockPermissionsAndroid.check.mockResolvedValueOnce(true);

    await expect(client.requestMicrophonePermission()).resolves.toBe(true);
    expect(mockPermissionsAndroid.check).toHaveBeenCalledWith(
      'android.permission.RECORD_AUDIO'
    );
    expect(mockPermissionsAndroid.request).not.toHaveBeenCalled();
    expect(mockNative.requestMicrophonePermission).not.toHaveBeenCalled();

    // 3. Android when not yet granted prompts via PermissionsAndroid.request and returns true on GRANTED
    mockNative.__resetAll();
    mockPlatform.OS = 'android';
    mockPermissionsAndroid.check.mockResolvedValueOnce(false);
    mockPermissionsAndroid.request.mockResolvedValueOnce('granted');

    await expect(client.requestMicrophonePermission()).resolves.toBe(true);
    expect(mockPermissionsAndroid.check).toHaveBeenCalledWith(
      'android.permission.RECORD_AUDIO'
    );
    expect(mockPermissionsAndroid.request).toHaveBeenCalledWith(
      'android.permission.RECORD_AUDIO'
    );
    expect(mockNative.requestMicrophonePermission).not.toHaveBeenCalled();

    // 4. Android returns false when PermissionsAndroid.request resolves DENIED or NEVER_ASK_AGAIN
    mockNative.__resetAll();
    mockPlatform.OS = 'android';
    mockPermissionsAndroid.check.mockResolvedValueOnce(false);
    mockPermissionsAndroid.request.mockResolvedValueOnce('denied');

    await expect(client.requestMicrophonePermission()).resolves.toBe(false);

    mockPermissionsAndroid.check.mockResolvedValueOnce(false);
    mockPermissionsAndroid.request.mockResolvedValueOnce('never_ask_again');

    await expect(client.requestMicrophonePermission()).resolves.toBe(false);
    expect(mockNative.requestMicrophonePermission).not.toHaveBeenCalled();
  });

  it('forwards 0.7.3 session config fields (ttsConfig, channelType, enableReconnectWelcomeMessage, WALK_UP, userInfo.customIntegrationAttributes)', async () => {
    client.setDelegate({
      handleAuthTokenRequest: async () => 'tok-073',
    });

    await client.startSession({
      storeId: 'store-8810',
      sessionId: 'sess-073',
      ttsConfig: { voiceId: 'en-US-Chirp3-HD-Aoede' },
      channelType: 'VEHICLE_APP',
      enableReconnectWelcomeMessage: true,
      userInfo: {
        preferredName: 'Alex',
        customIntegrationAttributes: {
          favoriteStores: ['1450', '2089'],
          favoriteOrders: [{ displayName: 'My Usual', seconds: 42 }],
          units: 'keep-raw',
          optionalNote: null,
        },
      },
      initialOrder: {
        items: [],
        fulfillment: {
          fulfillmentMethod: 'FULFILLMENT_METHOD_WALK_UP',
        },
      },
    });

    expect(mockNative.startSession).toHaveBeenCalledWith({
      storeId: 'store-8810',
      sessionId: 'sess-073',
      ttsConfig: { voiceId: 'en-US-Chirp3-HD-Aoede' },
      channelType: 'VEHICLE_APP',
      enableReconnectWelcomeMessage: true,
      userInfo: {
        preferredName: 'Alex',
        customIntegrationAttributes: {
          favoriteStores: ['1450', '2089'],
          favoriteOrders: [{ displayName: 'My Usual', seconds: 42 }],
          units: 'keep-raw',
          optionalNote: null,
        },
      },
      initialOrder: {
        items: [],
        fulfillment: {
          fulfillmentMethod: 'FULFILLMENT_METHOD_WALK_UP',
        },
      },
    });
  });

  it('round-trips CustomerInformation.nextTier (including string units normalization) and DELIVERY_STORE_SELECTION_FAILURE', async () => {
    const orderUpdates: OrderUpdateEvent[] = [];
    const endedEvents: SessionEndedEvent[] = [];
    client.onOrderUpdate((e) => orderUpdates.push(e));
    client.onSessionEnded((e) => endedEvents.push(e));

    client.setDelegate({
      handleAuthTokenRequest: async () => 'tok',
      handleLoyalty: async (request) => ({
        category: request.category,
        loyaltyMetadata: {
          customer: {
            name: 'Alex',
            tier: 'Gold',
            loyaltyAmount: { units: 450 },
            nextTier: {
              displayName: 'Legend',
              amountRequired: { units: 500 },
            },
          },
        },
      }),
    });

    await mockNative.__emit('onLoyaltyRequested', {
      requestId: 'req-next-tier',
      request: {
        category: 'LOYALTY_ACTION_CATEGORY_IDENTIFY_CUSTOMER',
      },
    });
    expect(mockNative.respondToLoyalty).toHaveBeenLastCalledWith(
      'req-next-tier',
      {
        category: 'LOYALTY_ACTION_CATEGORY_IDENTIFY_CUSTOMER',
        loyaltyMetadata: {
          customer: {
            name: 'Alex',
            tier: 'Gold',
            loyaltyAmount: { units: 450 },
            nextTier: {
              displayName: 'Legend',
              amountRequired: { units: 500 },
            },
          },
        },
      }
    );

    // Simulate iOS Codable string-encoded units on CustomerInformation.nextTier
    await mockNative.__emit('onOrderUpdate', {
      sessionId: 'sess-073',
      updatedOrderState: {
        items: [],
        changed: true,
        status: 'SUCCEEDED',
        detailedMessage: '',
      },
      order: {
        items: [],
        fulfillment: {
          fulfillmentMethod: 'FULFILLMENT_METHOD_WALK_UP',
        },
        metadata: {
          loyaltyMetadata: {
            customer: {
              name: 'Alex',
              tier: 'Gold',
              loyaltyAmount: { units: '450' },
              nextTier: {
                displayName: 'Legend',
                amountRequired: { units: '500' },
              },
            },
          },
        },
      },
    });

    const customer = orderUpdates[0]?.order?.metadata?.loyaltyMetadata?.customer;
    expect(customer?.loyaltyAmount?.units).toBe(450);
    expect(customer?.nextTier).toEqual({
      displayName: 'Legend',
      amountRequired: { units: 500 },
    });
    expect(orderUpdates[0]?.order?.fulfillment?.fulfillmentMethod).toBe(
      'FULFILLMENT_METHOD_WALK_UP'
    );

    await mockNative.__emit('onSessionEnded', {
      sessionId: 'sess-073',
      endSession: {
        type: 'DELIVERY_STORE_SELECTION_FAILURE',
        reason: 'No delivering store available.',
      },
    });
    expect(endedEvents[0]?.endSession.type).toBe(
      'DELIVERY_STORE_SELECTION_FAILURE'
    );
  });

  it('bridges handleValidateDeliveryAddress for omitted handler, mid-session setDelegate, and thrown errors', async () => {
    await client.initialize({
      gcpProjectName: 'demo-project',
      location: 'global',
      brand: 'demo-brand',
    });

    // 1. Omitted handler responds with { __unhandled: true }
    client.setDelegate({
      handleAuthTokenRequest: async () => 'tok',
    });
    await mockNative.__emit('onValidateDeliveryAddressRequested', {
      requestId: 'val-unhandled',
      request: {
        deliveryAddress: {
          address: { postalCode: '94043' },
        },
      },
    });
    expect(
      mockNative.respondToValidateDeliveryAddress
    ).toHaveBeenLastCalledWith('val-unhandled', { __unhandled: true });

    // 2. Mid-session handler registration works immediately
    const receivedRequests: ValidateDeliveryAddressRequest[] = [];
    client.setDelegate({
      handleAuthTokenRequest: async () => 'tok',
      handleValidateDeliveryAddress: async (request) => {
        receivedRequests.push(request);
        if (request.deliveryAddress?.address?.postalCode === '00000') {
          throw new Error('Geocoder unavailable');
        }
        return {
          success: true,
          validationStatus: 'VALIDATION_STATUS_VALID',
          validDeliveryStores: [{ store: '1450' }],
        };
      },
    });

    await mockNative.__emit('onValidateDeliveryAddressRequested', {
      requestId: 'val-ok',
      request: {
        deliveryAddress: {
          address: {
            regionCode: 'US',
            postalCode: '94043',
            locality: 'Mountain View',
            addressLines: ['1600 Amphitheatre Pkwy'],
          },
          coordinates: { latitude: 37.422, longitude: -122.084 },
        },
      },
    });
    expect(receivedRequests).toHaveLength(1);
    expect(receivedRequests[0]?.deliveryAddress?.address?.postalCode).toBe(
      '94043'
    );
    expect(
      mockNative.respondToValidateDeliveryAddress
    ).toHaveBeenLastCalledWith('val-ok', {
      success: true,
      validationStatus: 'VALIDATION_STATUS_VALID',
      validDeliveryStores: [{ store: '1450' }],
    });

    // 3. Thrown error -> { __error: true, errorMessage }
    await mockNative.__emit('onValidateDeliveryAddressRequested', {
      requestId: 'val-err',
      request: {
        deliveryAddress: {
          address: { postalCode: '00000' },
        },
      },
    });
    expect(
      mockNative.respondToValidateDeliveryAddress
    ).toHaveBeenLastCalledWith('val-err', {
      __error: true,
      errorMessage: 'Geocoder unavailable',
    });
  });
});
