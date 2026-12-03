/*
 *  Copyright (c) 2026, WSO2 LLC. (http://www.wso2.com)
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

package io.ballerina.flowmodelgenerator.extension;

import io.ballerina.modelgenerator.commons.ModuleCoordinate;
import io.ballerina.modelgenerator.commons.SearchDatabaseManager;
import io.ballerina.modelgenerator.commons.SearchResult;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.Collectors;

/**
 * Tests the function-search queries of {@link SearchDatabaseManager} against the real shipped
 * {@code search-index.sqlite}.
 *
 * <p>The function path shares the organization-aware matching, fair-share pagination and bounds clamping of the type
 * path but has no golden fixture that pages past the first result set, so the behaviour is pinned here instead.
 * Index data points these lean on:</p>
 * <ul>
 *     <li>{@code ballerina/os} has 7 functions and {@code ballerina/time} 18 - an uneven pair that shows whether a
 *     page is shared fairly rather than consumed by the larger module.</li>
 *     <li>{@code ballerina/np} has 1 function while {@code ballerinax/np} has none, so a name-only match would
 *     attribute one organization's function to the other.</li>
 * </ul>
 *
 * <p>Should the shipped index be regenerated and these counts drift, re-derive them with
 * {@code SELECT p.org, p.name, COUNT(f.id) FROM Package p LEFT JOIN Function f ON f.package_id = p.id GROUP BY p.id}
 * rather than relaxing the assertions.</p>
 *
 * @since 1.8.0
 */
public class SearchDatabaseManagerFunctionSearchTest {

    private static final String BALLERINA = "ballerina";
    private static final String BALLERINAX = "ballerinax";
    private static final String ABSENT_ORG = "totally-fake-org-xyz";
    // The page sizes the editor asks for a function search with: the helper pane's library search (LibrariesView) 12,
    // the node and agent panels' FUNCTIONS_PAGE_SIZE 60. SearchCommand.DEFAULT_LIMIT, 20, is only for a request that
    // names no limit, which a typed query never is.
    private static final List<Integer> PAGE_SIZES = List.of(12, 60);

    private final SearchDatabaseManager dbManager = SearchDatabaseManager.getInstance();

    private static ModuleCoordinate mod(String org, String moduleName) {
        return new ModuleCoordinate(org, moduleName);
    }

    private static Set<ModuleCoordinate> osAndTime() {
        return Set.of(mod(BALLERINA, "os"), mod(BALLERINA, "time"));
    }

    @Test(description = "Org-scoped raw pages tile the entire eligible source for default and typed queries")
    public void testOrgScopedPagesTileTheSource() {
        for (String query : List.of("", "workflow", "print", "int")) {
            for (String org : List.of(BALLERINA, BALLERINAX)) {
                List<SearchResult> expected = dbManager.searchFunctions(query, Integer.MAX_VALUE, 0).stream()
                        .filter(row -> org.equals(row.packageInfo().org())).toList();
                List<SearchResult> actual = new ArrayList<>();
                for (int offset = 0; ; offset += 23) {
                    List<SearchResult> page = dbManager.searchFunctions(query, 23, offset, org);
                    actual.addAll(page);
                    if (page.size() < 23) {
                        break;
                    }
                }
                Assert.assertEquals(actual, expected, org + "/" + query);
            }
        }
    }

    @Test(description = "Organization predicates apply to both FTS-only and LIKE-only matches before paging")
    public void testOrgFilterCoversBothSearchBranches() {
        List<SearchResult> standard = dbManager.searchFunctions("int", Integer.MAX_VALUE, 0, BALLERINA);
        Assert.assertTrue(standard.stream().allMatch(row -> BALLERINA.equals(row.packageInfo().org())));
        Assert.assertTrue(standard.stream().anyMatch(row -> "lang.int".equals(row.packageInfo().moduleName())
                && "abs".equals(row.name())), "Description/module FTS-only match must remain reachable");
        Assert.assertTrue(standard.stream().anyMatch(row -> "lang.string".equals(row.packageInfo().moduleName())
                && "codePointCompare".equals(row.name())), "Function-name LIKE-only match must remain reachable");
        Assert.assertEquals(standard.stream().filter(row -> "io".equals(row.packageInfo().moduleName())
                && "fprintln".equals(row.name())).count(), 1L, "A match in both branches must be deduplicated");
        List<SearchResult> extended = dbManager.searchFunctions("int", Integer.MAX_VALUE, 0, BALLERINAX);
        Assert.assertFalse(extended.isEmpty());
        Assert.assertTrue(extended.stream().allMatch(row -> BALLERINAX.equals(row.packageInfo().org())));
        Assert.assertTrue(dbManager.searchFunctions("int", 100, 0, ABSENT_ORG).isEmpty());
        Assert.assertTrue(dbManager.searchFunctions("", 100, 0, ABSENT_ORG).isEmpty());
    }

    @Test(description = "A query of several words must find the function whose name runs them together")
    public void testWordsOfQueryFoundInFunctionName() {
        for (String query : List.of("code point compare", "code compare", "Code  Point", "compare code",
                "point compare code")) {
            Assert.assertTrue(dbManager.searchFunctions(query, Integer.MAX_VALUE, 0, BALLERINA).stream()
                            .anyMatch(row -> "lang.string".equals(row.packageInfo().moduleName())
                                    && "codePointCompare".equals(row.name())),
                    "codePointCompare must be found for the query '" + query + "'");
        }
    }

    @Test(description = "Every word of a query must be found: one missing word rules the function out")
    public void testFunctionNameLackingAWordIsNotFound() {
        Assert.assertTrue(dbManager.searchFunctions("codepoint zzzmissing", Integer.MAX_VALUE, 0, BALLERINA)
                .stream().noneMatch(row -> "codePointCompare".equals(row.name())));
    }

    /**
     * Searching a function by its name, within its organization, must list every function of that name on the first
     * page whenever there are no more of them than a page holds, even when the query names a module too.
     *
     * <p>A module named by the query is listed ahead of loose matches, and until a function named by it went ahead of
     * that module, the module's every function took the page: on a page of 12, {@code "map"} listed 12 of
     * {@code lang.map}'s 14 functions and none of {@code array:map}, {@code stream:map} or {@code table:map}, and
     * {@code "test"} lost {@code file:test} to the {@code test} module. Asserted over every function name of the
     * shipped index rather than those.</p>
     */
    @Test(description = "A search for a function's name lists every function of that name on the first page")
    public void testFunctionNameQueryListsEveryFunctionOfThatName() throws SQLException {
        for (String org : List.of(BALLERINA, BALLERINAX)) {
            Map<String, Set<String>> byName = functionsByName(functionsByModule(org));
            for (int pageSize : PAGE_SIZES) {
                List<String> checked = new ArrayList<>();
                List<String> failures = new ArrayList<>();
                for (Map.Entry<String, Set<String>> name : byName.entrySet()) {
                    String function = name.getValue().iterator().next();
                    // Typed as the user would: a quoted identifier without its quote.
                    String query = function.substring(function.indexOf(':') + 1).replaceFirst("^'", "");
                    // A name the query sanitizer can't spell back, such as one holding an escaped character, can't
                    // be searched for by its name at all.
                    if (name.getValue().size() > pageSize || !queryKey(query).equals(name.getKey())) {
                        continue;
                    }
                    checked.add(query);
                    Set<String> missing = new TreeSet<>(name.getValue());
                    dbManager.searchFunctions(query, pageSize, 0, org).forEach(row -> missing.remove(qualified(row)));
                    if (!missing.isEmpty()) {
                        failures.add(org + " (query '" + query + "', page of " + pageSize + ") missing " + missing);
                    }
                }
                if (BALLERINA.equals(org)) {
                    // Lost array:map, stream:map and table:map to lang.map on a page of 12 before this rule.
                    Assert.assertTrue(checked.contains("map"),
                            "'map' must stay in the corpus this rule is checked against");
                }
                Assert.assertTrue(failures.isEmpty(), String.join("\n", failures));
            }
        }
    }

    /**
     * Searching a module by its own name, within its organization, must list every function of that module on the
     * first page whenever the module has no more functions than a page holds, beside any function the query names.
     *
     * <p>FTS ranks tie in large blocks, so equal-ranked rows fell back to alphabetical order and a module named by
     * the query sank under modules whose names merely start with it: on a page of 60, {@code ballerinax/health.hl7v2}
     * showed none of its 10 functions, {@code health.fhir.r4} 30 of 45 and {@code edifact.d03a.finance} 5 of 7; on a
     * page of 12, {@code ballerina/lang.int} showed 7 of 9. Asserted over every module of the shipped index rather
     * than those, so a regenerated index keeps being checked against the rule rather than a few reported cases.</p>
     *
     * <p>Related to wso2/product-integrator#1761, whose reported case, {@code ballerina/edi}, this search already
     * listed in full: it is organization-scoped, and the {@code edifact.*} modules that crowd {@code edi} out of an
     * unscoped search are {@code ballerinax}'s.</p>
     */
    @Test(description = "A search for a module's name lists all of that module's functions on the first page")
    public void testModuleNameQueryListsTheWholeModule() throws SQLException {
        for (String org : List.of(BALLERINA, BALLERINAX)) {
            Map<String, Set<String>> modules = functionsByModule(org);
            Map<String, Set<String>> byName = functionsByName(modules);
            for (int pageSize : PAGE_SIZES) {
                List<String> checked = new ArrayList<>();
                List<String> failures = new ArrayList<>();
                for (Map.Entry<String, Set<String>> module : modules.entrySet()) {
                    // A function the query names goes ahead of the module, so it takes its place on the page first.
                    if (module.getValue().size() + namedElsewhere(byName, module.getKey(), module.getKey())
                            > pageSize) {
                        continue;
                    }
                    checked.add(module.getKey());
                    Set<String> missing = missingFromFirstPage(module.getKey(), org, pageSize, module.getKey(),
                            module.getValue());
                    if (!missing.isEmpty()) {
                        failures.add(org + "/" + module.getKey() + " (page of " + pageSize + ") missing " + missing);
                    }
                }
                if (BALLERINAX.equals(org)) {
                    // Listed none of its 10 functions on either page before a named module was put first.
                    Assert.assertTrue(checked.contains("health.hl7v2"),
                            "ballerinax/health.hl7v2 must stay in the corpus this rule is checked against");
                }
                Assert.assertTrue(failures.isEmpty(), String.join("\n", failures));
            }
        }
    }

    @Test(description = "A search for a module name's last segment lists all of that module's functions")
    public void testLastModuleSegmentQueryListsTheWholeModule() throws SQLException {
        for (String org : List.of(BALLERINA, BALLERINAX)) {
            Map<String, Set<String>> modules = functionsByModule(org);
            Map<String, Set<String>> byName = functionsByName(modules);
            Map<String, List<String>> byLastSegment = new TreeMap<>();
            for (String module : modules.keySet()) {
                byLastSegment.computeIfAbsent(lastSegment(module), key -> new ArrayList<>()).add(module);
            }
            for (int pageSize : PAGE_SIZES) {
                List<String> failures = new ArrayList<>();
                for (Map.Entry<String, Set<String>> module : modules.entrySet()) {
                    String segment = lastSegment(module.getKey());
                    // Modules sharing a last segment share the first page between them, so only a module that the
                    // segment names alone can be expected to fill it, after any function the segment names.
                    if (module.getValue().size() + namedElsewhere(byName, segment, module.getKey()) > pageSize
                            || byLastSegment.get(segment).size() > 1) {
                        continue;
                    }
                    Set<String> missing = missingFromFirstPage(segment, org, pageSize, module.getKey(),
                            module.getValue());
                    if (!missing.isEmpty()) {
                        failures.add(org + "/" + module.getKey() + " (query '" + segment + "', page of " + pageSize
                                + ") missing " + missing);
                    }
                }
                Assert.assertTrue(failures.isEmpty(), String.join("\n", failures));
            }
        }
    }

    @Test(description = "A module named in full outranks one whose name only ends with the query")
    public void testFullModuleNameOutranksTrailingSegment() throws SQLException {
        // "observe" names ballerina/observe in full, while ai.observe, workflow.observe and any other module whose name
        // ends with it share the next tier. Both those modules and their counts come from the index, so a regenerated
        // index changes what is expected rather than breaking the rule's check.
        Map<String, Set<String>> modules = functionsByModule(BALLERINA);
        // A function named "observe" would go ahead of both module tiers, so it is counted apart from its module.
        Set<String> named = functionsByName(modules).getOrDefault(queryKey("observe"), Set.of());
        int full = unnamedCount(modules, "observe", named);
        Map<String, Integer> trailing = new TreeMap<>();
        modules.forEach((module, functions) -> {
            // The words the query is compared with: '.' and '_' read as spaces, case ignored.
            if (module.replace('.', ' ').replace('_', ' ').toLowerCase(Locale.ROOT).endsWith(" observe")) {
                trailing.put(module, unnamedCount(modules, module, named));
            }
        });
        Assert.assertTrue(full > 0 && trailing.containsKey("ai.observe"),
                "the shipped index must hold ballerina/observe and ai.observe");
        int trailingRows = trailing.values().stream().mapToInt(Integer::intValue).sum();

        List<SearchResult> rows = dbManager.searchFunctions("observe", Integer.MAX_VALUE, 0, BALLERINA);
        Assert.assertEquals(rows.stream().limit(named.size()).map(SearchDatabaseManagerFunctionSearchTest::qualified)
                .collect(Collectors.toSet()), named, "a function named 'observe' comes ahead of every module");
        List<String> order = rows.stream().skip(named.size()).map(row -> row.packageInfo().moduleName()).toList();
        Assert.assertTrue(order.size() > full + trailingRows,
                "another module must match 'observe' loosely, or nothing shows the tiers ahead of a loose match");
        Assert.assertEquals(order.subList(0, full), Collections.nCopies(full, "observe"),
                "observe is named in full, so all of its functions come first");
        // The modules that end with the query share one tier, ordered by rank within it, so their rows can
        // interleave. The block after observe's must hold exactly their functions.
        Map<String, Integer> next = new TreeMap<>();
        for (String module : order.subList(full, full + trailingRows)) {
            next.merge(module, 1, Integer::sum);
        }
        Assert.assertEquals(next, trailing,
                "modules ending with the query come next, ahead of anything that only matches loosely");
    }

    private Set<String> missingFromFirstPage(String query, String org, int pageSize, String module,
                                             Set<String> functions) {
        Set<String> missing = new TreeSet<>(functions);
        for (SearchResult row : dbManager.searchFunctions(query, pageSize, 0, org)) {
            if (module.equals(row.packageInfo().moduleName())) {
                missing.remove(row.name());
            }
        }
        return missing;
    }

    private static String lastSegment(String module) {
        return module.substring(module.lastIndexOf('.') + 1);
    }

    private static String qualified(SearchResult row) {
        return row.packageInfo().moduleName() + ":" + row.name();
    }

    /** A function name as a query is compared with it: no leading quote, no '_', case ignored. */
    private static String nameKey(String function) {
        return function.replaceFirst("^'", "").replace("_", "").toLowerCase(Locale.ROOT);
    }

    /** A query as a function name is compared with it: its sanitized words run together, case ignored. */
    private static String queryKey(String query) {
        return String.join("", SearchDatabaseManager.sanitizeQuery(query).split("\\s+")).toLowerCase(Locale.ROOT);
    }

    /** Every function, as {@code module:function}, under the name a query spells it with. */
    private static Map<String, Set<String>> functionsByName(Map<String, Set<String>> modules) {
        Map<String, Set<String>> byName = new TreeMap<>();
        modules.forEach((module, functions) -> functions.forEach(function ->
                byName.computeIfAbsent(nameKey(function), key -> new TreeSet<>()).add(module + ":" + function)));
        return byName;
    }

    /** How many functions outside the module the query names, each of which goes ahead of the module's own. */
    private static long namedElsewhere(Map<String, Set<String>> byName, String query, String module) {
        return byName.getOrDefault(queryKey(query), Set.of()).stream()
                .filter(function -> !function.startsWith(module + ":")).count();
    }

    private static int unnamedCount(Map<String, Set<String>> modules, String module, Set<String> named) {
        return (int) modules.getOrDefault(module, Set.of()).stream()
                .filter(function -> !named.contains(module + ":" + function)).count();
    }

    private Map<String, Set<String>> functionsByModule(String org) throws SQLException {
        Map<String, Set<String>> modules = new TreeMap<>();
        String sql = "SELECT p.name AS module_name, f.name AS function_name FROM Package p "
                + "JOIN Function f ON f.package_id = p.id WHERE p.org = ?";
        try (Connection conn = DriverManager.getConnection(dbManager.getDbPath());
             PreparedStatement stmt = conn.prepareStatement(sql)) {
            stmt.setString(1, org);
            try (ResultSet rs = stmt.executeQuery()) {
                while (rs.next()) {
                    modules.computeIfAbsent(rs.getString("module_name"), key -> new TreeSet<>())
                            .add(rs.getString("function_name"));
                }
            }
        }
        Assert.assertFalse(modules.isEmpty(), "the shipped index must hold " + org + " functions");
        return modules;
    }

    @Test(description = "A query for one org's module must not return a same-named module from another org")
    public void testSearchFunctionsByPackagesMatchesRequestedOrgOnly() {
        List<SearchResult> ballerinaResults =
                dbManager.searchFunctionsByPackages(Set.of(mod(BALLERINA, "np")), List.of(), 100, 0);
        Assert.assertEquals(ballerinaResults.size(), 1);
        Assert.assertEquals(ballerinaResults.getFirst().packageInfo().org(), BALLERINA);

        Assert.assertTrue(
                dbManager.searchFunctionsByPackages(Set.of(mod(BALLERINAX, "np")), List.of(), 100, 0).isEmpty(),
                "ballerinax/np has no functions of its own and must not fall back to ballerina/np's rows");
        Assert.assertTrue(
                dbManager.searchFunctionsByPackages(Set.of(mod(ABSENT_ORG, "os")), List.of(), 100, 0).isEmpty(),
                "no such org publishes os, so its 7 functions must not leak out under another org");
    }

    @Test(description = "A large module must not consume the whole page while a small one starves")
    public void testFairShareSplitsThePageAcrossModules() {
        List<SearchResult> page = dbManager.searchFunctionsByPackages(osAndTime(), List.of(), 10, 0);
        Assert.assertEquals(page.size(), 10);

        long osCount = page.stream().filter(r -> "os".equals(r.packageInfo().moduleName())).count();
        long timeCount = page.stream().filter(r -> "time".equals(r.packageInfo().moduleName())).count();
        Assert.assertEquals(osCount, 5, "os (7 functions) must get its half of the window rather than be crowded out");
        Assert.assertEquals(timeCount, 5, "time (18 functions) must be capped at its fair share");
    }

    @Test(description = "Consecutive pages must tile: every row exactly once, none dropped or duplicated")
    public void testPaginationTilesWithoutGapsOrOverlaps() {
        Set<ModuleCoordinate> modules = osAndTime();
        int total = 25;

        List<String> seen = new ArrayList<>();
        for (int offset = 0; offset < total; offset += 6) {
            for (SearchResult result : dbManager.searchFunctionsByPackages(modules, List.of(), 6, offset)) {
                seen.add(result.packageInfo().org() + "/" + result.packageInfo().moduleName() + ":" + result.name());
            }
        }
        Assert.assertEquals(seen.size(), total,
                "ballerina/os=7 + ballerina/time=18; paging must return every row exactly once");
        Assert.assertEquals(new HashSet<>(seen).size(), total, "paging must not repeat a row across pages");
    }

    @Test(description = "Negative limit/offset must clamp rather than hit SQLite's unlimited LIMIT")
    public void testNegativeLimitAndOffsetAreClamped() {
        Set<ModuleCoordinate> modules = osAndTime();
        Assert.assertTrue(dbManager.searchFunctionsByPackages(modules, List.of(), -1, 0).isEmpty());
        Assert.assertTrue(dbManager.searchFunctionsByPackages(modules, List.of(), -1, -1).isEmpty());

        // A negative offset must behave like offset 0 rather than shifting the window backwards.
        Assert.assertEquals(dbManager.searchFunctionsByPackages(modules, List.of(), 6, -5),
                dbManager.searchFunctionsByPackages(modules, List.of(), 6, 0));
    }

    @Test(description = "A large limit must not overflow the pagination window end")
    public void testHugeLimitDoesNotOverflowWindow() {
        Assert.assertEquals(
                dbManager.searchFunctionsByPackages(osAndTime(), List.of(), Integer.MAX_VALUE, 1).size(), 24);
    }

    @Test(description = "The function-name filter must apply inside the fair-share window and stay org-scoped")
    public void testFunctionNameFilterIsOrgScopedAndCounted() {
        List<String> names = List.of("getEnv", "utcNow");
        List<SearchResult> results = dbManager.searchFunctionsByPackages(osAndTime(), names, 10, 0);

        Assert.assertEquals(results.size(), 2, "the name filter must narrow the pool, not just the returned page");
        Set<String> returned = new HashSet<>();
        for (SearchResult result : results) {
            returned.add(result.name());
            Assert.assertEquals(result.packageInfo().org(), BALLERINA);
        }
        Assert.assertEquals(returned, Set.of("getEnv", "utcNow"));

        Assert.assertTrue(
                dbManager.searchFunctionsByPackages(Set.of(mod(ABSENT_ORG, "os")), names, 10, 0).isEmpty(),
                "the name filter must not bypass organization scoping");
    }

    @Test(description = "An empty module set must return nothing rather than the whole index")
    public void testEmptyModuleSetReturnsNothing() {
        Assert.assertTrue(dbManager.searchFunctionsByPackages(Set.of(), List.of(), 100, 0).isEmpty());
    }
}
