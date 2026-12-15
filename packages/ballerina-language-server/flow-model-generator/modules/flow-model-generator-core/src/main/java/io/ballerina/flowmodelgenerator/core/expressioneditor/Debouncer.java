/*
 *  Copyright (c) 2025, WSO2 LLC. (http://www.wso2.com)
 *
 *  WSO2 LLC. licenses this file to you under the Apache License,
 *  Version 2.0 (the "License"); you may not use this file except
 *  in compliance with the License.
 *  You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 *  Unless required by applicable law or agreed to in writing,
 *  software distributed under the License is distributed on an
 *  "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 *  KIND, either express or implied.  See the License for the
 *  specific language governing permissions and limitations
 *  under the License.
 */

package io.ballerina.flowmodelgenerator.core.expressioneditor;

import io.ballerina.flowmodelgenerator.core.expressioneditor.services.DebouncedExpressionEditorRequest;

import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * Debouncing ensures that a task is only executed after a specified delay has passed since its last invocation,
 * cancelling any pending executions in between. This class follows the Singleton pattern, ensuring only one instance
 * exists across the application.
 *
 * @since 1.0.0
 */
public class Debouncer {

    // Time unit for the delay
    private static final TimeUnit TIME_UNIT = TimeUnit.MILLISECONDS;

    // Map to hold scheduled tasks
    private final ConcurrentHashMap<String, ScheduledTaskHolder<?>> delayedMap;

    // Single-thread scheduler to debounce tasks.
    private final ScheduledExecutorService scheduler;

    private Debouncer() {
        scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "ExpressionEditorDebouncer");
            t.setDaemon(true);
            return t;
        });
        delayedMap = new ConcurrentHashMap<>();
    }

    /**
     * Debounce the given DebouncedExpressionEditorApi request by scheduling it to execute after the provided delay.
     * Any previously scheduled task with the same key is cancelled.
     */
    public <T> CompletableFuture<T> debounce(DebouncedExpressionEditorRequest<T> request) {
        long delay = request.getDelay();
        String key = request.getKey();
        CompletableFuture<T> promise = new CompletableFuture<>();

        // Schedule the task to run after the specified delay.
        Future<?> scheduledFuture = scheduler.schedule(() -> {
            try {
                T result = request.call();
                promise.complete(result);
            } catch (Exception ex) {
                promise.completeExceptionally(ex);
            } finally {
                // The request restores the document itself (DebouncedExpressionEditorRequest.call). A newer request
                // may have replaced this one's entry already; that entry is the newer one's to remove.
                delayedMap.computeIfPresent(key, (k, holder) -> holder.promise() == promise ? null : holder);
            }
        }, delay, TIME_UNIT);

        // Replace any existing scheduled task with the new one.
        @SuppressWarnings("unchecked")
        ScheduledTaskHolder<T> prev = (ScheduledTaskHolder<T>) delayedMap.put(key,
                new ScheduledTaskHolder<>(promise, scheduledFuture));
        if (prev != null) {
            prev.future().cancel(true);
            prev.promise().completeExceptionally(new CancellationException("Debounced by a new request"));
        }
        return promise;
    }

    /**
     * Runs a task on the same thread as the debounced requests, so it never overlaps their edits to the shadow
     * document.
     *
     * @param task the task to run
     * @return a CompletableFuture that completes with the task's result
     */
    public <T> CompletableFuture<T> submit(Supplier<T> task) {
        return CompletableFuture.supplyAsync(task, scheduler);
    }

    public static Debouncer getInstance() {
        return Holder.INSTANCE;
    }

    private static class Holder {

        private static final Debouncer INSTANCE = new Debouncer();
    }

    /**
     * Holder for scheduled task information.
     *
     * @param <T>     the type of result promised by the CompletableFuture.
     * @param promise the CompletableFuture that will eventually complete with the result of the scheduled task.
     * @param future  the Future representing the scheduled task, allowing for control over task execution.
     */
    private record ScheduledTaskHolder<T>(CompletableFuture<T> promise, Future<?> future) {
    }
}
