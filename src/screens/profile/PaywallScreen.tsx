import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { RootStackParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ApiError } from '../../api/client';
import { DemoBadge } from '../../components/DemoBadge';
import { useApiResource } from '../../hooks/useApiResource';
import { mockSubscriptionPlans } from '../../api/mockData';
import {
  DEFAULT_PLAN_SKUS,
  PaywallPlans,
  SubscriptionPlan,
  fetchPaywallPlans,
  restorePurchasesOnServer,
  verifyStorePurchase,
} from '../../api/paywallApi';
import {
  StoreProductsResult,
  buySubscription,
  fetchStoreProducts,
  finishStorePurchase,
  restoreStorePurchases,
} from '../../api/storeApi';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

/** Design snapshot used until the plans endpoint is published. */
const DEMO_PLANS: SubscriptionPlan[] = mockSubscriptionPlans.map((plan) => ({
  ...plan,
  sku: DEFAULT_PLAN_SKUS[plan.id] ?? null,
}));

export const PaywallScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const { colors } = useTheme();
  const { entitlements, refreshSession } = useAuth();
  const { showError, showInfo, showSuccess } = useToast();

  const [selectedPlanId, setSelectedPlanId] = useState('six_months');
  const [busy, setBusy] = useState(false);
  const [store, setStore] = useState<StoreProductsResult | null>(null);

  const { data, error, isDemo: apiIsDemo, refresh } = useApiResource<PaywallPlans>(fetchPaywallPlans, {
    refetchOnFocus: false,
  });

  const plans = data?.plans?.length ? data.plans : DEMO_PLANS;
  const isDemo = apiIsDemo || Boolean(data?.pending);
  const selectedTier = plans.find((plan) => plan.id === selectedPlanId) ?? plans[0];

  const skus = useMemo(
    () =>
      Array.from(
        new Set(
          plans
            .map((plan) => plan.sku ?? DEFAULT_PLAN_SKUS[plan.id] ?? null)
            .filter((sku): sku is string => Boolean(sku)),
        ),
      ),
    [plans],
  );
  const skuKey = skus.join(',');

  // Warm the store so the localised price can replace the snapshot price.
  useEffect(() => {
    if (skus.length === 0) return undefined;
    let alive = true;
    void fetchStoreProducts(skus).then((result) => {
      if (alive) setStore(result);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skuKey]);

  const planPrice = useCallback(
    (plan: SubscriptionPlan) => {
      const sku = plan.sku ?? DEFAULT_PLAN_SKUS[plan.id] ?? null;
      const product = sku ? store?.products[sku] : undefined;
      return product?.displayPrice || plan.price;
    },
    [store],
  );

  const handleContinue = useCallback(async () => {
    if (busy || !selectedTier) return;

    if (entitlements?.is_active) {
      showInfo('Your subscription is already active.', 'Already subscribed');
      return;
    }

    const sku = selectedTier.sku ?? DEFAULT_PLAN_SKUS[selectedTier.id] ?? null;
    setBusy(true);

    try {
      const products = store ?? (await fetchStoreProducts(sku ? [sku] : []));
      if (!store) setStore(products);

      if (!products.available) {
        showInfo(
          products.reason ?? 'In-app purchases are not available on this build.',
          'Store unavailable',
        );
        return;
      }

      const product = sku ? products.products[sku] : undefined;
      if (!sku || !product) {
        showInfo(
          'This plan is not published in the store yet. It will appear here once the product ids are live.',
          'Plan not live yet',
        );
        return;
      }

      const outcome = await buySubscription(sku);
      if (outcome.status === 'cancelled') {
        showInfo('Purchase cancelled. No charge was made.', 'Cancelled');
        return;
      }
      if (outcome.status === 'failed') {
        showError(outcome.message, 'Purchase failed');
        return;
      }

      const purchase = outcome.purchase;
      const verdict = await verifyStorePurchase({
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        productId: purchase.productId,
        transactionId: purchase.id ?? null,
        purchaseToken: purchase.purchaseToken ?? null,
      });

      await finishStorePurchase(purchase);
      await refreshSession();

      if (verdict.granted) {
        showSuccess(
          'Your subscription is active - every lesson and quiz is unlocked.',
          'Welcome to Premium',
          () => navigation.goBack(),
        );
      } else if (verdict.pending) {
        showInfo(
          'Payment received. Premium unlocks as soon as purchase verification is live; your account refreshes on the next launch.',
          'Verification pending',
          () => navigation.goBack(),
        );
      } else {
        showInfo(
          verdict.message ?? 'Purchase received. Refresh your profile in a moment to see the new entitlement.',
          'Almost there',
        );
      }
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Something went wrong while completing the purchase.',
        'Purchase failed',
      );
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    entitlements?.is_active,
    navigation,
    refreshSession,
    selectedTier,
    showError,
    showInfo,
    showSuccess,
    store,
  ]);

  const handleRestore = useCallback(async () => {
    if (busy) return;
    setBusy(true);

    try {
      const restored = await restoreStorePurchases();

      if (!restored.available) {
        showInfo(restored.reason ?? 'Restoring purchases needs the store build.', 'Store unavailable');
        return;
      }
      if (restored.purchases.length === 0) {
        showInfo('No previous purchases were found for this account.', 'Nothing to restore');
        return;
      }

      const active = restored.purchases.filter(
        (item) => item.purchaseState === 'purchased' || !item.purchaseState,
      );
      const verdict = await restorePurchasesOnServer(
        active.map((item) => ({
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
          productId: item.productId,
          transactionId: item.id ?? null,
          purchaseToken: item.purchaseToken ?? null,
        })),
      );

      await Promise.all(active.map((item) => finishStorePurchase(item)));
      await refreshSession();

      if (verdict.granted) {
        showSuccess('Your subscription has been restored.', 'Restored', () => navigation.goBack());
      } else if (verdict.pending) {
        showInfo(
          'Purchases restored on this device. Premium reactivates once server verification is live.',
          'Restored on device',
        );
      } else {
        showInfo(
          'Store purchases were found, but the backend has no active subscription for this account yet.',
          'Not active yet',
        );
      }
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Restoring purchases failed.', 'Restore failed');
    } finally {
      setBusy(false);
    }
  }, [busy, navigation, refreshSession, showError, showInfo, showSuccess]);

  const features = [
    'All 7,000+ ministerial quizzes, translated',
    '124 video lessons in Bangla',
    'Audio explanation for every quiz',
    'Picture dictionary & road signs',
    'Live E-Class and chat with a teacher',
    'Study offline, anywhere',
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Close Button */}
      <View style={styles.topBar}>
        <View style={{ width: 36 }} />
        <TouchableOpacity
          style={styles.closeBtn}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <DemoBadge visible={isDemo} style={styles.demoBadge} />

        {error && !isDemo ? (
          <View style={[styles.errorBar, { backgroundColor: colors.errorLight, borderColor: colors.error }]}>
            <Ionicons name="cloud-offline-outline" size={15} color={colors.error} />
            <Text style={[styles.errorText, { color: colors.error }]} numberOfLines={2}>
              {error}
            </Text>
            <TouchableOpacity onPress={refresh} accessibilityRole="button" accessibilityLabel="Retry">
              <Text style={[styles.errorRetry, { color: colors.error }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Crown Icon Box */}
        <View style={[styles.crownBox, { backgroundColor: '#F59E0B' }]}>
          <Ionicons name="ribbon" size={32} color="#FFFFFF" />
        </View>

        <Text style={[styles.title, { color: colors.textPrimary }]}>Unlock the full course</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Everything you need to pass the theory exam the first time.
        </Text>

        {/* Feature Checkpoints */}
        <View style={styles.featuresList}>
          {features.map((item, index) => (
            <View key={index} style={styles.featureRow}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
              <Text style={[styles.featureText, { color: colors.textPrimary }]}>{item}</Text>
            </View>
          ))}
        </View>

        {/* 3 Subscription Cards */}
        <View style={styles.plansContainer}>
          {plans.map((plan) => {
            const isSelected = selectedPlanId === plan.id;

            return (
              <TouchableOpacity
                key={plan.id}
                style={[
                  styles.planCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: isSelected ? colors.primary : colors.border,
                    borderWidth: isSelected ? 2 : 1,
                  },
                ]}
                onPress={() => setSelectedPlanId(plan.id)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={plan.title + ' ' + planPrice(plan)}
              >
                {plan.isBest && (
                  <View style={[styles.bestPill, { backgroundColor: colors.primary }]}>
                    <Text style={styles.bestPillText}>BEST</Text>
                  </View>
                )}

                <Text style={[styles.planTitle, { color: colors.textMuted }]}>{plan.title}</Text>
                <Text style={[styles.planPrice, { color: colors.textPrimary }]}>{planPrice(plan)}</Text>
                {plan.subtitle ? (
                  <Text style={[styles.planSubtitle, { color: colors.textMuted }]} numberOfLines={2}>
                    {plan.subtitle}
                  </Text>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Bottom CTA & Legal */}
      <View style={[styles.bottomBar, { borderTopColor: colors.borderLight }]}>
        <TouchableOpacity
          style={[
            styles.continueButton,
            { backgroundColor: colors.primary, opacity: busy ? 0.85 : 1 },
          ]}
          onPress={handleContinue}
          disabled={busy}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy }}
          accessibilityLabel="Continue to purchase"
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.continueButtonText}>
              {'Continue · ' + (selectedTier ? planPrice(selectedTier) : '')}
            </Text>
          )}
        </TouchableOpacity>

        <View style={styles.legalRow}>
          <TouchableOpacity onPress={handleRestore} disabled={busy} accessibilityRole="button">
            <Text style={[styles.legalLink, { color: colors.textMuted, opacity: busy ? 0.5 : 1 }]}>
              Restore purchase
            </Text>
          </TouchableOpacity>
          <Text style={{ color: colors.textMuted }}>·</Text>
          <TouchableOpacity>
            <Text style={[styles.legalLink, { color: colors.textMuted }]}>Terms</Text>
          </TouchableOpacity>
          <Text style={{ color: colors.textMuted }}>·</Text>
          <TouchableOpacity>
            <Text style={[styles.legalLink, { color: colors.textMuted }]}>Privacy</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  closeBtn: {
    padding: 6,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  demoBadge: {
    marginBottom: 12,
  },
  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    includeFontPadding: false,
  },
  errorRetry: {
    fontSize: 12,
    fontWeight: '700',
    includeFontPadding: false,
  },
  crownBox: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 24,
  },
  featuresList: {
    gap: 14,
    marginBottom: 28,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  featureText: {
    fontSize: 15,
    fontWeight: '600',
  },
  plansContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
    gap: 8,
  },
  planCard: {
    flex: 1,
    borderRadius: 16,
    padding: 14,
    alignItems: 'center',
    position: 'relative',
    minHeight: 125,
    justifyContent: 'center',
  },
  bestPill: {
    position: 'absolute',
    top: -10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  bestPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  planTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  planPrice: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 4,
  },
  planSubtitle: {
    fontSize: 11,
    textAlign: 'center',
  },
  bottomBar: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    gap: 12,
  },
  continueButton: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  legalRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  legalLink: {
    fontSize: 12,
  },
});
