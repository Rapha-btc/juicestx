;; forked form 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.juice-sbtc-autoswap
(impl-trait .juice-swap-vault-trait-v2.swap-vault-trait)

(define-constant ERR_RECOVERY_TOO_SOON (err u16046))
(define-constant ERR_BUSY (err u16045))
(define-constant ERR_UNAUTHORIZED (err u16000))
(define-constant ERR_NO_FUNDS (err u16006))
(define-constant ERR_INVALID_PRICE (err u16013))
(define-constant ERR_WINDOW_CLOSED (err u16030))
(define-constant ERR_WINDOW_OPEN (err u16031))
(define-constant ERR_NO_CLOCK (err u16032))
(define-constant ERR_ORACLE_DIA (err u16035))
(define-constant ERR_ORACLE_STALE (err u16036))
(define-constant ERR_ORACLE_DIVERGED (err u16037))
(define-constant ERR_NO_BLOCK_TIME (err u16038))
(define-constant ERR_CHUNK_TOO_BIG (err u16039))
(define-constant ERR_SOME_FUNDS (err u16043))
(define-constant ERR_COOLDOWN (err u16044))
(define-constant ERR_BELOW_FLOOR (err u16047))
(define-constant ERR_VAULT_ACTIVE (err u16049))
;; Router rounding: each leg can land up to 2 sats under the limit (four legs,
;; 8), plus the Zest walk on router v6-1: up to 32 bins, each rounding up to 2
;; sats against the seller (64) (bounty mwofjt42 #5, Valiant Brio F-01).
;; Also the dust line: a leftover at or under the slack can't be sold (a
;; router sale needs more), so it counts as empty and rides into the next
;; batch instead of holding it open until the recovery (bounty mwofjt42 #38).
(define-constant ROUTER_SLACK_SATS u72)
(define-constant ERR_OUT_OF_RANGE (err u16033))
(define-constant ERR_SPLIT_MISMATCH (err u16040))
(define-constant ERR_UPDATE_REQUIRED (err u16041))

(define-constant PRICE_PRECISION u100000000)
(define-constant DECIMAL_FACTOR u100)
(define-constant BPS_PRECISION u10000)

(define-constant POOL .juice-pool-sbtc-signer)
(define-constant SBTC_TOKEN 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token)
(define-constant ASSET_SBTC "sbtc-token")
(define-constant WSTX_TOKEN 'SM1793C4R5PZ4NS4VQ4WMP7SKKYVH8JZEWSZ9HCCR.token-stx-v-1-2)
(define-constant ASSET_WSTX "wstx")

(define-constant JING_MARKET 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.markets-sbtc-stx-jing-v6-5)
(define-constant JING_ROUTER 'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.swap-router-sbtc-stx-jing-v6-1)

(define-constant RECOVERY_DELAY_BLOCKS u432)
(define-constant MAX_DIA_AGE u7200)
(define-constant MAX_WINDOW_BLOCKS u288)
(define-constant MAX_LEEWAY_BPS u1000)
(define-constant MAX_SLIPPAGE_BPS u1000)
(define-constant MAX_DIA_BAND_BPS u5000)
(define-constant MAX_CHUNK_SATS u100000000)

(define-constant MAX_COOLDOWN_BLOCKS u144)

(define-constant VELAR_SLIPPAGE_BPS u60)

(define-constant MAX_NO_PYTH_SLIPPAGE_BPS u5000)

(define-constant MAX_PYTH_FEE_BUDGET u10000000)

(define-constant MAX_MAKER_SPREAD_BPS u50)

(define-data-var no-pyth-slippage-bps uint u1000)

(define-data-var pyth-fee-budget uint u0)

(define-data-var maker-spread-bps uint u1)

(define-data-var window-blocks uint u288)
(define-data-var leeway-bps uint u500)
(define-data-var slippage-bps uint u100)
(define-data-var max-chunk-sats uint u1000000)
(define-data-var dia-band-bps uint u1000)
(define-data-var router-cooldown-blocks uint u1)
(define-data-var last-router-swap uint u0)
(define-data-var batch-start (optional uint) none)
(define-data-var ready-to-finish bool false)

(define-public (set-no-pyth-slippage-bps (bps uint))
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (<= bps MAX_NO_PYTH_SLIPPAGE_BPS) ERR_OUT_OF_RANGE)
    (var-set no-pyth-slippage-bps bps)
    (print {
      notification: "set-no-pyth-slippage-bps",
      payload: { value: bps },
    })
    (ok true)
  )
)

(define-public (set-pyth-fee-budget (ustx uint))
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (<= ustx MAX_PYTH_FEE_BUDGET) ERR_OUT_OF_RANGE)
    (var-set pyth-fee-budget ustx)
    (print {
      notification: "set-pyth-fee-budget",
      payload: { value: ustx },
    })
    (ok true)
  )
)

(define-public (set-maker-spread-bps (bps uint))
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (<= bps MAX_MAKER_SPREAD_BPS) ERR_OUT_OF_RANGE)
    (var-set maker-spread-bps bps)
    (print {
      notification: "set-maker-spread-bps",
      payload: { value: bps },
    })
    (ok true)
  )
)

(define-public (set-window-blocks (blocks uint))
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)

    (asserts! (is-none (var-get batch-start)) ERR_BUSY)
    (asserts! (<= blocks MAX_WINDOW_BLOCKS) ERR_OUT_OF_RANGE)
    (var-set window-blocks blocks)
    (print {
      notification: "set-window-blocks",
      payload: { value: blocks },
    })
    (ok true)
  )
)

(define-public (set-leeway-bps (bps uint))
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (<= bps MAX_LEEWAY_BPS) ERR_OUT_OF_RANGE)
    (var-set leeway-bps bps)
    (print {
      notification: "set-leeway-bps",
      payload: { value: bps },
    })
    (ok true)
  )
)

(define-public (set-slippage-bps (bps uint))
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (<= bps MAX_SLIPPAGE_BPS) ERR_OUT_OF_RANGE)
    (var-set slippage-bps bps)
    (print {
      notification: "set-slippage-bps",
      payload: { value: bps },
    })
    (ok true)
  )
)

(define-public (set-max-chunk-sats (sats uint))
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (and (> sats u0) (<= sats MAX_CHUNK_SATS)) ERR_OUT_OF_RANGE)
    (var-set max-chunk-sats sats)
    (print {
      notification: "set-max-chunk-sats",
      payload: { value: sats },
    })
    (ok true)
  )
)

(define-public (set-dia-band-bps (bps uint))
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (<= bps MAX_DIA_BAND_BPS) ERR_OUT_OF_RANGE)
    (var-set dia-band-bps bps)
    (print {
      notification: "set-dia-band-bps",
      payload: { value: bps },
    })
    (ok true)
  )
)

(define-public (set-router-cooldown (blocks uint))
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (<= blocks MAX_COOLDOWN_BLOCKS) ERR_OUT_OF_RANGE)
    (var-set router-cooldown-blocks blocks)
    (print {
      notification: "set-router-cooldown",
      payload: { value: blocks },
    })
    (ok true)
  )
)

(define-public (fund (amount uint))
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (is-none (var-get batch-start)) ERR_BUSY)
    (asserts! (not (var-get ready-to-finish)) ERR_BUSY)
    (asserts! (> amount u0) ERR_NO_FUNDS)
    (try! (contract-call? SBTC_TOKEN transfer amount POOL current-contract none))
    (var-set batch-start (some burn-block-height))
    (print {
      notification: "fund",
      payload: {
        amount: amount,
        batch-start: burn-block-height,
      },
    })
    (ok amount)
  )
)

(define-private (market-total)
  (let ((cycle (contract-call? JING_MARKET get-current-cycle)))
    (+ (contract-call? JING_MARKET get-token-x-deposit cycle current-contract)
      (contract-call? JING_MARKET get-token-x-parked current-contract)
      (default-to u0
        (get amount
          (contract-call? JING_MARKET get-token-x-pending-deposit
            current-contract
          ))
      ))
  )
)

(define-public (close-batch)
  (let ((on-market (market-total)))
    (and
      (> on-market u0)
      (<= (+ on-market (sbtc-balance)) ROUTER_SLACK_SATS)
      (is-ok (reclaim-core))
    )
    (asserts! (is-empty) ERR_SOME_FUNDS)
    (asserts! (is-some (var-get batch-start)) ERR_NO_CLOCK)
    (var-set batch-start none)
    (var-set ready-to-finish true)
    (ok (print {
      notification: "close-batch",
      payload: { burn-height: burn-block-height },
    }))
  )
)

(define-public (finish)
  (let (
      (balance (stx-get-balance current-contract))
      (reserve (var-get pyth-fee-budget))
      (amount (if (> balance reserve)
        (- balance reserve)
        u0
      ))
    )
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (var-get ready-to-finish) ERR_NO_CLOCK)
    (and
      (> amount u0)
      (try! (as-contract? ((with-stx amount))
        (try! (stx-transfer? amount current-contract POOL))
      ))
    )
    (var-set ready-to-finish false)
    (print {
      notification: "finish",
      payload: {
        amount: amount,
        reserve: (- balance amount),
      },
    })
    (ok amount)
  )
)

(define-public (emergency-recover)
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (let (
        (start (unwrap! (var-get batch-start) ERR_NO_CLOCK))
        (cycle (contract-call? JING_MARKET get-current-cycle))
        (escrowed (default-to u0
          (get amount
            (contract-call? JING_MARKET get-token-x-pending-deposit
              current-contract
            ))
        ))
      )
      (asserts! (>= burn-block-height (+ start RECOVERY_DELAY_BLOCKS))
        ERR_RECOVERY_TOO_SOON
      )
      (let (
          (resting (contract-call? JING_MARKET get-token-x-deposit cycle current-contract))
          (parked (contract-call? JING_MARKET get-token-x-parked current-contract))
        )
        (if (or
            (> escrowed u0)
            (> resting u0)
            (> parked u0)
          )
          (begin
            (try! (reclaim-core))
            true
          )
          true
        )
      )
      (let (
          (sbtc (sbtc-balance))
          (stx (stx-get-balance current-contract))
        )
        (if (> sbtc u0)
          (begin
            (try! (as-contract? ((with-ft SBTC_TOKEN ASSET_SBTC sbtc))
              (try! (contract-call? SBTC_TOKEN transfer sbtc current-contract POOL none))
            ))
            true
          )
          true
        )
        (if (> stx u0)
          (begin
            (try! (as-contract? ((with-stx stx))
              (try! (stx-transfer? stx current-contract POOL))
            ))
            true
          )
          true
        )
        (asserts! (is-empty) ERR_SOME_FUNDS)
        (var-set batch-start none)
        (var-set ready-to-finish false)
        (print {
          notification: "emergency-recover",
          payload: {
            sbtc: sbtc,
            stx: stx,
          },
        })
        (ok {
          sbtc: sbtc,
          stx: stx,
        })
      )
    )
  )
)

(define-public (jing-place (update (buff 8192)))
  (let (
      (floor (ask-of (try! (vault-mid update))))
      (amount (sbtc-balance))
    )
    (asserts! (window-open) ERR_WINDOW_CLOSED)
    (try! (check-amount amount))
    (try! (as-contract? ((with-ft SBTC_TOKEN ASSET_SBTC amount))
      (try! (contract-call? JING_MARKET deposit-token-x amount floor
        (some (var-get maker-spread-bps)) SBTC_TOKEN ASSET_SBTC
      ))
    ))
    (ok (print {
      notification: "jing-place",
      payload: {
        amount: amount,
        floor: floor,
      },
    }))
  )
)

(define-public (jing-reclaim)
  (begin
    (asserts! (window-elapsed) ERR_WINDOW_OPEN)
    (reclaim-core)
  )
)

(define-public (jing-take
    (requested uint)
    (update (buff 8192))
  )
  (let ((amount (sweep-amount requested)))
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (asserts! (window-elapsed) ERR_WINDOW_OPEN)
    (try! (check-amount amount))
    (let ((limit (floor-of (try! (vault-mid update)))))
      (let ((result (try! (as-contract?
          (
            (with-ft SBTC_TOKEN ASSET_SBTC amount)
            (with-stx (var-get pyth-fee-budget))
          )
          (try! (contract-call? JING_MARKET swap amount limit update SBTC_TOKEN
            ASSET_SBTC WSTX_TOKEN ASSET_WSTX true
          ))
        ))))
        (close-if-empty)
        (ok (print {
          notification: "jing-take",
          payload: {
            amount: amount,
            limit-price: limit,
            out: (get token-y-received result),
          },
        }))
      )
    )
  )
)

;; No update-age check here, on purpose. The market's taker rebate grows with
;; the age of the update the caller passes: 20 bps up to 30 s old, +1 bp/s,
;; capped at 70 bps (markets-sbtc-stx-jing-v6-5). The CityCoins vault rejects
;; anything over 20 bps (bounty mw4761 H3, ERR_STALE_UPDATE). Here the swap is
;; run by our own keeper, which always sends a fresh update, so the check would
;; only spend a market read. Accepted risk: a third party calling with an old
;; update costs the vault at most 50 bps extra rebate on one chunk, once per
;; router cooldown, and every leg still clears the oracle floor.
(define-public (router-swap (update (buff 8192)))
  (let (
      (amount (chunk-amount))
      (mid (try! (vault-mid update)))
      (limit (floor-of mid))
      (mins (contract-call? JING_MARKET get-min-deposits))
    )
    (asserts! (window-elapsed) ERR_WINDOW_OPEN)
    (try! (check-amount amount))
    (try! (cooldown-tick))
    (let ((result (try! (as-contract?
        ;; the market refunds the unfilled rest (under min-x), the rebate on it (at
        ;; most 0.7% of min-x) and rebate rounding dust (at most 51 sats), and the
        ;; router re-sells them: 2 x min-x covers it while min-x >= 52 (it is 1000)
        (
          (with-ft SBTC_TOKEN ASSET_SBTC (+ amount (* u2 (get min-token-x mins))))
          (with-stx (var-get pyth-fee-budget))
        )
        (try! (contract-call? JING_ROUTER smart-swap-sbtc-for-stx amount limit
          (some update) mid u0
        ))
      ))))
      (let ((sold (- amount (get unsold result))))
        (asserts! (> sold ROUTER_SLACK_SATS) ERR_BELOW_FLOOR)
        (asserts!
          (>= (get out result) (floor-out (- sold ROUTER_SLACK_SATS) limit))
          ERR_BELOW_FLOOR
        )
      )
      (close-if-empty)
      (ok (print {
        notification: "router-swap",
        payload: {
          amount: amount,
          limit-price: limit,
          mid: mid,
          out: (get out result),
          unsold: (get unsold result),
        },
      }))
    )
  )
)

;; Zest leg of a split sale (router v6-1). Selling sBTC is Zest's x -> y (pool u3: x = sBTC), so
;; the caller passes the ticks walking up from the market. The route price
;; (Zest's max-price) is Zest's PRICE-SATURATION, i.e. no price cap: the leg's floor is `amm-mins.zest`, floor-out of
;; the same oracle limit as dlmm and xyk, scaled by the router to what Zest
;; filled. zest u0 with an empty list skips the leg (required until Zest pool
;; u3 exists: the total min-out counts the Zest slice).
(define-private (zest-route (ticks (list 32 int)))
  {
    ticks: ticks,
    price: u295147905179352825856000000000000000000,
  }
)

;; Split sales come in two pairs.
;; - router-swap-split / router-swap-split-dia keep the exact
;;   juice-swap-vault-trait-v2 signatures and payloads, so the live
;;   juice-pool-sbtc-signer can switch to this vault and call them as before.
;;   They send nothing to Zest.
;; - router-swap-split-zest / router-swap-split-dia-zest add the Zest leg. The
;;   live pool has no wrapper for them, so the pool's admin (get-admin on
;;   juice-pool-sbtc-signer, it follows the pool's own admin handover) calls
;;   them directly. No new key or setter.
(define-private (assert-pool-admin)
  (ok (asserts! (is-eq contract-caller (contract-call? POOL get-admin))
    ERR_UNAUTHORIZED
  ))
)

(define-private (split-core
    (amount uint)
    (jing uint)
    (zest uint)
    (zest-ticks (list 32 int))
    (dlmm uint)
    (xyk uint)
    (velar uint)
    (update (buff 8192))
  )
  (let (
      (mid (try! (vault-mid update)))
      (limit (floor-of mid))
      (velar-limit (/ (* mid (- BPS_PRECISION VELAR_SLIPPAGE_BPS)) BPS_PRECISION))
      (mins {
        zest: (floor-out zest limit),
        dlmm: (floor-out dlmm limit),
        xyk: (floor-out xyk limit),
        velar: (floor-out velar velar-limit),
      })
      (market-mins (contract-call? JING_MARKET get-min-deposits))
    )
    (asserts! (is-eq amount (+ jing zest dlmm xyk velar)) ERR_SPLIT_MISMATCH)
    (asserts! (window-elapsed) ERR_WINDOW_OPEN)
    (asserts! (<= amount (var-get max-chunk-sats)) ERR_CHUNK_TOO_BIG)
    (try! (check-amount amount))
    (try! (cooldown-tick))
    (let ((result (try! (as-contract?
        (
          (with-ft SBTC_TOKEN ASSET_SBTC (+ amount (get min-token-x market-mins)))
          (with-stx (var-get pyth-fee-budget))
        )
        (try! (contract-call? JING_ROUTER swap-sbtc-for-stx amount jing limit
          (some update) none {
          zest: zest,
          dlmm: dlmm,
          xyk: xyk,
          velar: velar,
        }
          mins
          (+ (floor-out (+ jing zest dlmm xyk) limit) (floor-out velar velar-limit))
          (zest-route zest-ticks)
        ))
      ))))
      (close-if-empty)
      (ok {
        limit-price: limit,
        velar-limit: velar-limit,
        mid: mid,
        out: (get out result),
        unsold: (get unsold result),
      })
    )
  )
)

(define-private (split-dia-core
    (amount uint)
    (zest uint)
    (zest-ticks (list 32 int))
    (dlmm uint)
    (xyk uint)
    (velar uint)
  )
  (begin
    (asserts! (is-eq amount (+ zest dlmm xyk velar)) ERR_SPLIT_MISMATCH)
    (asserts! (window-elapsed) ERR_WINDOW_OPEN)
    (asserts! (<= amount (var-get max-chunk-sats)) ERR_CHUNK_TOO_BIG)
    (try! (check-amount amount))
    (try! (cooldown-tick))
    (let ((price (try! (get-no-pyth-price))))
      (let (
          (limit (get limit price))
          (mins {
            zest: (floor-out zest limit),
            dlmm: (floor-out dlmm limit),
            xyk: (floor-out xyk limit),
            velar: (floor-out velar limit),
          })
        )
        (let ((result (try! (as-contract? ((with-ft SBTC_TOKEN ASSET_SBTC amount))
            (try! (contract-call? JING_ROUTER swap-sbtc-for-stx amount u0 limit none
              none {
              zest: zest,
              dlmm: dlmm,
              xyk: xyk,
              velar: velar,
            }
              mins (floor-out amount limit) (zest-route zest-ticks)
            ))
          ))))
          (close-if-empty)
          (ok {
            mid: (get mid price),
            limit-price: limit,
            price-source: (get source price),
            dia-error: (get dia-error price),
            out: (get out result),
            unsold: (get unsold result),
          })
        )
      )
    )
  )
)

(define-public (router-swap-split
    (amount uint)
    (jing uint)
    (dlmm uint)
    (xyk uint)
    (velar uint)
    (update (buff 8192))
  )
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (let ((r (try! (split-core amount jing u0 (list) dlmm xyk velar update))))
      (ok (print {
        notification: "router-swap-split",
        payload: {
          amount: amount,
          jing: jing,
          dlmm: dlmm,
          xyk: xyk,
          velar: velar,
          limit-price: (get limit-price r),
          velar-limit: (get velar-limit r),
          mid: (get mid r),
          out: (get out r),
          unsold: (get unsold r),
        },
      }))
    )
  )
)

(define-public (router-swap-split-zest
    (amount uint)
    (jing uint)
    (zest uint)
    (zest-ticks (list 32 int))
    (dlmm uint)
    (xyk uint)
    (velar uint)
    (update (buff 8192))
  )
  (begin
    (try! (assert-pool-admin))
    (let ((r (try! (split-core amount jing zest zest-ticks dlmm xyk velar update))))
      (ok (print {
        notification: "router-swap-split-zest",
        payload: {
          amount: amount,
          jing: jing,
          zest: zest,
          dlmm: dlmm,
          xyk: xyk,
          velar: velar,
          limit-price: (get limit-price r),
          velar-limit: (get velar-limit r),
          mid: (get mid r),
          out: (get out r),
          unsold: (get unsold r),
        },
      }))
    )
  )
)

(define-public (router-swap-split-dia
    (amount uint)
    (dlmm uint)
    (xyk uint)
    (velar uint)
  )
  (begin
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (let ((r (try! (split-dia-core amount u0 (list) dlmm xyk velar))))
      (ok (print {
        notification: "router-swap-split-dia",
        payload: {
          amount: amount,
          dlmm: dlmm,
          xyk: xyk,
          velar: velar,
          mid: (get mid r),
          limit-price: (get limit-price r),
          price-source: (get price-source r),
          dia-error: (get dia-error r),
          out: (get out r),
          unsold: (get unsold r),
        },
      }))
    )
  )
)

(define-public (router-swap-split-dia-zest
    (amount uint)
    (zest uint)
    (zest-ticks (list 32 int))
    (dlmm uint)
    (xyk uint)
    (velar uint)
  )
  (begin
    (try! (assert-pool-admin))
    (let ((r (try! (split-dia-core amount zest zest-ticks dlmm xyk velar))))
      (ok (print {
        notification: "router-swap-split-dia-zest",
        payload: {
          amount: amount,
          zest: zest,
          dlmm: dlmm,
          xyk: xyk,
          velar: velar,
          mid: (get mid r),
          limit-price: (get limit-price r),
          price-source: (get price-source r),
          dia-error: (get dia-error r),
          out: (get out r),
          unsold: (get unsold r),
        },
      }))
    )
  )
)

(define-read-only (get-no-pyth-price)
  (match (get-dia-price)
    mid (let ((limit (/ (* mid (- BPS_PRECISION (var-get no-pyth-slippage-bps))) BPS_PRECISION)))
      (asserts! (> limit u0) ERR_INVALID_PRICE)
      (ok {
        mid: mid,
        limit: limit,
        source: "dia",
        dia-error: none,
      })
    )
    dia-error (let (
        (mid (try! (contract-call?
          'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.rfq-sbtc-stx-jing-v2-3
          get-native-price
        )))
        (limit (/ mid u2))
      )
      (asserts! (> limit u0) ERR_INVALID_PRICE)
      (ok {
        mid: mid,
        limit: limit,
        source: "native",
        dia-error: (some dia-error),
      })
    )
  )
)

(define-read-only (get-dia-value (key (string-ascii 32)))
  (let (
      (res (unwrap!
        (contract-call? 'SP1G48FZ4Y7JY8G2Z0N51QTCYGBQ6F4J43J77BQC0.dia-oracle
          get-value key
        )
        ERR_ORACLE_DIA
      ))
      (last-time (unwrap! (get-stacks-block-info? time (- stacks-block-height u1))
        ERR_NO_BLOCK_TIME
      ))
      (ts (/ (get timestamp res) u1000))
      (v (get value res))
    )
    (asserts! (> v u0) ERR_INVALID_PRICE)
    (asserts! (>= (+ ts MAX_DIA_AGE) last-time) ERR_ORACLE_STALE)
    (ok v)
  )
)

(define-read-only (get-dia-price)
  (let (
      (stx-usd (try! (get-dia-value "STX/USD")))
      (btc-usd (try! (get-dia-value "BTC/USD")))
      (price (/ (* btc-usd PRICE_PRECISION) stx-usd))
    )
    (asserts! (> price u0) ERR_INVALID_PRICE)
    (ok price)
  )
)

(define-read-only (window-open)
  (match (var-get batch-start)
    s (< burn-block-height (+ s (var-get window-blocks)))
    false
  )
)

(define-read-only (window-elapsed)
  (match (var-get batch-start)
    s (>= burn-block-height (+ s (var-get window-blocks)))
    false
  )
)

(define-private (sweep-amount (amount uint))
  (let ((balance (sbtc-balance)))
    (if (<= balance (var-get max-chunk-sats))
      balance
      amount
    )
  )
)

(define-private (chunk-amount)
  (let (
      (balance (sbtc-balance))
      (chunk (var-get max-chunk-sats))
    )
    (if (<= balance chunk)
      balance
      chunk
    )
  )
)

;; Sweep a retired vault. After the pool switches to a new vault, this one
;; keeps its dust (<= ROUTER_SLACK_SATS sBTC) and the Pyth fee reserve (STX,
;; <= MAX_PYTH_FEE_BUDGET), and nothing else can move them. The pool admin
;; sends both to `recipient` once the vault is neither active nor pending (the
;; pool only rotates an idle vault, so nothing else needs checking).
(define-public (sweep (recipient principal))
  (let (
      (sbtc (sbtc-balance))
      (stx (stx-get-balance current-contract))
    )
    ;; the pool's admin (same gate as the -zest splits)
    (try! (assert-pool-admin))
    ;; only a retired vault: not the pool's active vault, nor the one pending
    (asserts! (not (is-eq (contract-call? POOL get-swap-vault) current-contract))
      ERR_VAULT_ACTIVE
    )
    (asserts!
      (not (is-eq (get vault (contract-call? POOL get-pending-swap-vault))
        (some current-contract)
      ))
      ERR_VAULT_ACTIVE
    )
    (and
      (> sbtc u0)
      (try! (as-contract? ((with-ft SBTC_TOKEN ASSET_SBTC sbtc))
        (try! (contract-call? SBTC_TOKEN transfer sbtc current-contract recipient none))
      ))
    )
    (and
      (> stx u0)
      (try! (as-contract? ((with-stx stx))
        (try! (stx-transfer? stx current-contract recipient))
      ))
    )
    (ok (print {
      notification: "sweep",
      payload: {
        recipient: recipient,
        sbtc: sbtc,
        stx: stx,
      },
    }))
  )
)

(define-private (sbtc-balance)
  (unwrap-panic (contract-call? 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token
    get-balance current-contract
  ))
)

(define-private (current-mid (update (buff 8192)))
  (let (
      (mid (try! (contract-call? JING_MARKET refresh-mid update)))
      (band (var-get dia-band-bps))
    )
    (asserts! (> mid u0) ERR_INVALID_PRICE)
    (if (> band u0)
      (let ((dia (try! (get-dia-price))))
        (asserts! (>= (* mid BPS_PRECISION) (* dia (- BPS_PRECISION band)))
          ERR_ORACLE_DIVERGED
        )
        (asserts! (<= (* mid BPS_PRECISION) (* dia (+ BPS_PRECISION band)))
          ERR_ORACLE_DIVERGED
        )
        (ok mid)
      )
      (ok mid)
    )
  )
)

(define-private (vault-mid (update (buff 8192)))
  (as-contract? ((with-stx (var-get pyth-fee-budget)))
    (try! (current-mid update))
  )
)

(define-private (ask-of (mid uint))
  (/ (* mid (- BPS_PRECISION (var-get leeway-bps))) BPS_PRECISION)
)

(define-private (floor-of (mid uint))
  (/ (* mid (- BPS_PRECISION (var-get slippage-bps))) BPS_PRECISION)
)

(define-private (floor-out
    (amount uint)
    (limit uint)
  )
  (/ (* amount limit) (* PRICE_PRECISION DECIMAL_FACTOR))
)

(define-private (cooldown-tick)
  (begin
    (asserts!
      (>= burn-block-height
        (+ (var-get last-router-swap) (var-get router-cooldown-blocks))
      )
      ERR_COOLDOWN
    )
    (ok (var-set last-router-swap burn-block-height))
  )
)

(define-private (check-amount (amount uint))
  (begin
    (asserts! (> amount u0) ERR_NO_FUNDS)
    (asserts! (<= amount (sbtc-balance)) ERR_NO_FUNDS)
    (ok true)
  )
)

(define-private (reclaim-core)
  (let ((refunded (try! (as-contract? ()
      (try! (contract-call? JING_MARKET cancel-token-x-deposit SBTC_TOKEN ASSET_SBTC))
    ))))
    (ok (print {
      notification: "jing-reclaim",
      payload: { amount: refunded },
    }))
  )
)

(define-read-only (get-clock)
  (let ((start (var-get batch-start)))
    {
      batch-start: start,
      ready-to-finish: (var-get ready-to-finish),
      window-ends: (match start
        s (some (+ s (var-get window-blocks)))
        none
      ),
      window-open: (window-open),
      window-elapsed: (window-elapsed),
      burn-height: burn-block-height,
    }
  )
)

(define-private (close-if-empty)
  (if (is-empty)
    (begin
      (var-set batch-start none)
      (var-set ready-to-finish true)
    )
    false
  )
)

(define-read-only (is-empty)
  (let ((cycle (contract-call?
      'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.markets-sbtc-stx-jing-v6-5
      get-current-cycle
    )))
    (and
      (<= (sbtc-balance) ROUTER_SLACK_SATS)
      (is-eq
        (contract-call?
          'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.markets-sbtc-stx-jing-v6-5
          get-token-x-deposit cycle current-contract
        )
        u0
      )
      (is-eq
        (contract-call?
          'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.markets-sbtc-stx-jing-v6-5
          get-token-x-parked current-contract
        )
        u0
      )
      (is-none (contract-call?
        'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.markets-sbtc-stx-jing-v6-5
        get-token-x-pending-deposit current-contract
      ))
    )
  )
)

(define-public (jing-refloor (update (buff 8192)))
  (let (
      (mid (try! (vault-mid update)))
      (floor (if (window-open)
        (ask-of mid)
        (floor-of mid)
      ))
    )
    (asserts! (is-eq contract-caller POOL) ERR_UNAUTHORIZED)
    (try! (as-contract? ()
      (try! (contract-call? JING_MARKET set-token-x-limit floor
        (some (var-get maker-spread-bps))
      ))
    ))
    (print {
      notification: "jing-refloor",
      payload: { floor: floor },
    })
    (ok floor)
  )
)

(define-read-only (get-config)
  {
    pool: POOL,
    recovery-delay-blocks: RECOVERY_DELAY_BLOCKS,
    window-blocks: (var-get window-blocks),
    leeway-bps: (var-get leeway-bps),
    slippage-bps: (var-get slippage-bps),
    no-pyth-slippage-bps: (var-get no-pyth-slippage-bps),
    pyth-fee-budget: (var-get pyth-fee-budget),
    maker-spread-bps: (var-get maker-spread-bps),
    max-chunk-sats: (var-get max-chunk-sats),
    dia-band-bps: (var-get dia-band-bps),
    router-cooldown-blocks: (var-get router-cooldown-blocks),
    last-router-swap: (var-get last-router-swap),
    market: JING_MARKET,
    router: JING_ROUTER,
  }
)

(define-read-only (get-upgrade-status)
  (let ((cycle (contract-call?
      'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.markets-sbtc-stx-jing-v6-5
      get-current-cycle
    )))
    (ok {
      pool: POOL,
      empty: (is-empty),
      sbtc-balance: (sbtc-balance),
      stx-balance: (stx-get-balance current-contract),
      batch-start: (var-get batch-start),
      jing-resting: (contract-call?
        'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.markets-sbtc-stx-jing-v6-5
        get-token-x-deposit cycle current-contract
      ),
      jing-parked: (contract-call?
        'SPV9K21TBFAK4KNRJXF5DFP8N7W46G4V9RCJDC22.markets-sbtc-stx-jing-v6-5
        get-token-x-parked current-contract
      ),
    })
  )
)