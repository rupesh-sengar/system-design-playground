import {
  ArrowRight,
  Check,
  ChevronDown,
  Minus,
  ShieldCheck,
} from "lucide-react";
import { useRef, useState } from "react";
import { frontendConfig } from "@/config/env";
import { useAppAuth } from "@/features/auth/app-auth";
import { trackEvent } from "@/shared/analytics/analytics";
import { getApiErrorMessage } from "@/shared/api/http";
import {
  type BillingInterval,
  type BillingPlan,
  type BillingPlanPrice,
  useCreateCheckoutSessionMutation,
  useGetBillingAccountQuery,
  useGetBillingPlansQuery,
  useVerifyRazorpaySubscriptionMutation,
} from "../api/billingApi";
import "./PricingPage.css";
interface PricingPageProps {
  onOpenAccount: () => void;
  onStartLearning: () => void;
}
const formatMoney = (price: BillingPlanPrice) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: price.currency,
    maximumFractionDigits: price.amountMinor % 100 ? 2 : 0,
  }).format(price.amountMinor / 100);
let scriptPromise: Promise<void> | null = null;
const loadCheckout = async () => {
  if (window.Razorpay) return;
  if (!scriptPromise)
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        script.remove();
        reject(new Error("Checkout could not be loaded. Please try again."));
      };
      document.body.appendChild(script);
    });
  await scriptPromise;
};
const planCopy = {
  free: {
    description: "Build your foundation, one decision at a time.",
    features: [
      "8 starter problems",
      "Six-stage practice workspace",
      "Notes and diagrams saved in this browser",
    ],
  },
  plus: {
    description: "Build consistency across a wider range of systems.",
    features: [
      "Everything in Free",
      "The full problem catalog",
      "Reference solutions for every stage",
      "Saved practice across devices",
      "A larger monthly AI allowance",
    ],
  },
  pro: {
    description: "Connect your decisions with a full-design debrief.",
    features: [
      "Everything in Plus",
      "Full-design AI reviews",
      "Feedback across all six stages",
      "Our largest monthly AI allowance",
    ],
  },
};
export const PricingPage = ({
  onOpenAccount,
  onStartLearning,
}: PricingPageProps) => {
  const { isApiAuthReady, isAuthenticated, isConfigured, isLoading, login } =
    useAppAuth();
  const {
    data: plans = [],
    error: plansError,
    isFetching: fetchingPlans,
    refetch,
  } = useGetBillingPlansQuery();
  const {
    data: account,
    error: accountError,
    isFetching: fetchingAccount,
  } = useGetBillingAccountQuery(undefined, { skip: !isApiAuthReady });
  const [createCheckout, createState] = useCreateCheckoutSessionMutation();
  const [verifySubscription, verifyState] =
    useVerifyRazorpaySubscriptionMutation();
  const [interval, setInterval] = useState<BillingInterval>("monthly");
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const openingRef = useRef(false);
  const billingEnabled = frontendConfig.features.billing && frontendConfig.features.pricing;
  const complimentary = account?.plan.source === "beta";
  const hasSubscription = Boolean(
    account?.subscription &&
    !["cancelled", "completed", "expired"].includes(
      account.subscription.status,
    ),
  );
  const busy =
    isLoading ||
    fetchingAccount ||
    createState.isLoading ||
    verifyState.isLoading ||
    checkoutOpen;
  const startCheckout = async (plan: BillingPlan, price: BillingPlanPrice) => {
    if (
      openingRef.current ||
      busy ||
      !billingEnabled ||
      !price.checkoutAvailable ||
      hasSubscription ||
      plan.tier === "free"
    )
      return;
    setRuntimeError(null);
    trackEvent("checkout_clicked", {
      interval,
      plan: plan.tier,
      isAuthenticated,
    });
    if (!isAuthenticated) {
      await login({ intent: "signup", returnToPath: "/pricing" });
      return;
    }
    if (!isApiAuthReady || !account) return;
    openingRef.current = true;
    try {
      await loadCheckout();
      if (!window.Razorpay)
        throw new Error("Checkout is unavailable. Please try again.");
      const response = await createCheckout({
        plan: plan.tier,
        interval,
        returnPath: "/pricing",
      }).unwrap();
      if (!window.Razorpay)
        throw new Error("Checkout is unavailable. Please try again.");
      const checkout = new window.Razorpay({
        ...response.data.checkout,
        modal: {
          ondismiss: () => {
            openingRef.current = false;
            setCheckoutOpen(false);
          },
        },
        handler: (payment) => {
          void (async () => {
            try {
              await verifySubscription({
                razorpayPaymentId: payment.razorpay_payment_id,
                razorpaySignature: payment.razorpay_signature,
                razorpaySubscriptionId: payment.razorpay_subscription_id,
              }).unwrap();
              onOpenAccount();
            } catch (error) {
              setRuntimeError(
                getApiErrorMessage(
                  error,
                  "Your payment could not be verified. Please contact support before paying again.",
                ),
              );
            } finally {
              openingRef.current = false;
              setCheckoutOpen(false);
            }
          })();
        },
      });
      checkout.on("payment.failed", (failure) =>
        setRuntimeError(
          failure.error?.description ??
            "Payment failed. Please review your payment details.",
        ),
      );
      setCheckoutOpen(true);
      checkout.open();
    } catch (error) {
      openingRef.current = false;
      setCheckoutOpen(false);
      setRuntimeError(getApiErrorMessage(error, "Unable to open checkout."));
    }
  };
  const rows = [
    {
      label: "Practice problems",
      values: ["8 starters", "Full catalog", "Full catalog"],
    },
    { label: "Six-stage practice workspace", values: plans.map(() => true) },
    {
      label: "Save notes & diagrams across devices",
      values: plans.map((p) => p.entitlements.cloudSync),
    },
    {
      label: "Reference solutions",
      values: plans.map(p => p.entitlements.editorials ? "Every problem" : "Not included"),
    },
    {
      label: "AI credits per month",
      values: plans.map((p) => p.usageQuotas.monthlyAi.toLocaleString()),
    },
    {
      label: "Full-design AI review",
      values: plans.map((p) => p.entitlements.advancedReview),
    },
  ];
  const sortedPlans = [...plans].sort((a, b) => a.rank - b.rank);
  return (
    <main className="pricing-page">
      <header className="pricing-heading">
        <p className="eyebrow">SIMPLE PLANS. ROOM TO GROW.</p>
        <h1>Invest in your next great design.</h1>
        <p>Start with the fundamentals. Choose more depth when you’re ready.</p>
        <div
          className="pricing-interval"
          role="group"
          aria-label="Billing interval"
        >
          <button
            aria-pressed={interval === "monthly"}
            onClick={() => setInterval("monthly")}
          >
            Monthly
          </button>
          <button
            aria-pressed={interval === "yearly"}
            onClick={() => setInterval("yearly")}
          >
            Yearly
          </button>
        </div>
        {!billingEnabled && (
          <p className="pricing-availability-note">
            Paid checkout is currently unavailable. You can still start with Free.
          </p>
        )}
      </header>
      {complimentary && (
        <div className="pricing-status">
          <ShieldCheck size={19} />
          <div>
            <strong>Your complimentary Plus access is active</strong>
            <p>
              Your existing Plus benefits remain included at no charge.
              View your account for access details.
            </p>
          </div>
          <button onClick={onOpenAccount}>
            View account <ArrowRight size={14} />
          </button>
        </div>
      )}
      {plansError && (
        <div className="pricing-alert" role="alert">
          {getApiErrorMessage(plansError, "Plans could not be loaded.")}
          <button onClick={() => void refetch()}>Try again</button>
        </div>
      )}
      {accountError && (
        <div className="pricing-alert" role="alert">
          {getApiErrorMessage(
            accountError,
            "Your current plan could not be loaded. Please refresh before purchasing.",
          )}
        </div>
      )}
      {runtimeError && (
        <div className="pricing-alert" role="alert">
          {runtimeError}
        </div>
      )}
      <section className="pricing-cards" aria-label="Choose a plan">
        {sortedPlans.map((plan) => {
          const price =
            plan.prices.find((p) => p.interval === interval) ??
            (plan.tier === "free" ? plan.prices[0] : undefined);
          const current = isAuthenticated && account?.plan.tier === plan.tier;
          const currentRank = account
            ? (sortedPlans.find((p) => p.tier === account.plan.tier)?.rank ?? 0)
            : 0;
          const included = Boolean(account) && plan.rank < currentRank;
          const canPurchase =
            billingEnabled &&
            Boolean(price?.checkoutAvailable) &&
            !hasSubscription &&
            plan.rank > currentRank;
          const label = current
            ? "Your current plan"
            : included
              ? "Included in your plan"
              : plan.tier === "free"
                ? "Start learning for free"
                : hasSubscription
                  ? "View your subscription"
                  : canPurchase
                    ? `Choose ${plan.label}`
                    : "Temporarily unavailable";
          const monthly = plan.prices.find((p) => p.interval === "monthly");
          const annual = plan.prices.find((p) => p.interval === "yearly");
          const saving =
            monthly && annual && monthly.amountMinor > 0
              ? Math.round(
                  (1 - annual.amountMinor / (monthly.amountMinor * 12)) * 100,
                )
              : 0;
          return (
            <article
              className={`pricing-card ${plan.tier === "plus" ? "pricing-card--featured" : ""}`}
              key={plan.tier}
            >
              <div className="pricing-card__title">
                <h2>{plan.label}</h2>
                {plan.tier === "plus" && <span>For regular practice</span>}
              </div>
              <p className="pricing-card__description">
                {planCopy[plan.tier].description}
              </p>
              <div className="pricing-card__price">
                {price ? (
                  <>
                    <strong>{formatMoney(price)}</strong>
                    <span>
                      /
                      {plan.tier === "free" || interval === "monthly"
                        ? "month"
                        : "year"}
                    </span>
                  </>
                ) : (
                  <strong>Unavailable</strong>
                )}
              </div>
              <p className="pricing-card__billing">
                {plan.tier === "free"
                  ? "Free to start. No card needed."
                  : interval === "yearly"
                    ? `Total for one year${saving > 0 ? ` · Save ${saving}% vs monthly` : ""}`
                    : "Billed monthly."}
              </p>
              <button
                className={
                  plan.tier === "plus" ? "primary-action" : "secondary-action"
                }
                disabled={
                  busy ||
                  (isAuthenticated && !account && plan.tier !== "free") ||
                  (!current &&
                    plan.tier !== "free" &&
                    !included &&
                    !canPurchase &&
                    !hasSubscription) ||
                  (!isConfigured && !isAuthenticated)
                }
                onClick={() => {
                  trackEvent("plan_selected", { plan: plan.tier, interval });
                  if (current || included || hasSubscription) onOpenAccount();
                  else if (plan.tier === "free") {
                    if (isAuthenticated) onStartLearning();
                    else void login({ intent: "signup", returnToPath: "/problems" });
                  } else if (price) void startCheckout(plan, price);
                }}
              >
                {label}
                {current ? <Check size={15} /> : <ArrowRight size={15} />}
              </button>
              <p className="pricing-card__inclusion">
                {plan.tier === "free"
                  ? "A complete place to begin"
                  : `Everything in ${plan.tier === "plus" ? "Free" : "Plus"}, and more`}
              </p>
              <ul>
                {planCopy[plan.tier].features.map((feature) => (
                  <li key={feature}>
                    <Check size={14} />
                    {feature}
                  </li>
                ))}
                <li>
                  <Check size={14} />
                  {plan.usageQuotas.monthlyAi.toLocaleString()} AI credits /
                  month
                </li>
              </ul>
            </article>
          );
        })}
        {fetchingPlans && plans.length === 0 && (
          <p className="pricing-loading" role="status">
            Loading plans and allowances…
          </p>
        )}
      </section>
      {plans.length > 0 && (
        <section className="pricing-details">
          <h2>Find your fit.</h2>
          <p>Compare what’s included in each account.</p>
          <div className="pricing-table-wrap">
            <table>
              <caption className="sr-only">Plan features comparison</caption>
              <thead>
                <tr>
                  <th scope="col">Included features</th>
                  {sortedPlans.map((p) => (
                    <th scope="col" key={p.tier}>
                      {p.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    {sortedPlans.map((plan) => {
                      const v =
                        row.values[
                          row.label === "Practice problems"
                            ? ["free", "plus", "pro"].indexOf(plan.tier)
                            : plans.findIndex((p) => p.tier === plan.tier)
                        ];
                      return (
                        <td key={plan.tier}>
                          {typeof v === "boolean" ? (
                            v ? (
                              <Check size={16} aria-label="Included" />
                            ) : (
                              <Minus size={16} aria-label="Not included" />
                            )
                          ) : (
                            v
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="pricing-faq" aria-labelledby="pricing-faq-title">
        <div>
          <p className="eyebrow">GOOD TO KNOW</p>
          <h2 id="pricing-faq-title">A few details before you start.</h2>
        </div>
        <div>
          {[
            [
              "Can I learn without paying?",
              "Yes. Eight starter problems and the six-stage practice workspace are free, with notes and diagrams saved in your browser. Create an account to use your included AI credits. Plus and Pro add account saving and reference solutions.",
            ],
            [
              "How do I get started?",
              "Create a free account and start practicing immediately. Choose Plus or Pro whenever you need the full catalog, cloud saving, and more AI credits.",
            ],
            [
              "What uses an AI credit?",
              "Hints, stage validations, and full-design reviews share your monthly AI allowance. Your reset date and remaining allowance are shown under Account → Plan & usage.",
            ],
            [
              "What happens when my credits run out?",
              "You can keep writing, drawing, reading accessible solutions, and saving your work. AI requests become available again when your allowance resets.",
            ],
            [
              "How are yearly plans billed?",
              "The yearly price is the total for a year. You will review payment details in checkout before authorizing any payment.",
            ],
          ].map(([question, answer]) => (
            <details key={question}>
              <summary>
                {question}
                <ChevronDown size={15} />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
};
