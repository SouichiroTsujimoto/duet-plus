import * as database from './database';

const SEMESTER_BY_LABEL: Record<string, string> = {
    "春": "春",
    "春学期": "春",
    "前期": "春",
    "秋": "秋",
    "秋学期": "秋",
    "後期": "秋",
    "通年": "通年",
};

function semesterFromRow(tr: Element): string | undefined {
    for (const cell of Array.from(tr.children)) {
        const text = cell.textContent?.replace(/\s+/g, "") ?? "";
        const semester = SEMESTER_BY_LABEL[text];
        if (semester) {
            return semester;
        }
    }
    return undefined;
}

function classCode(value: string | undefined): string | undefined {
    if (value && /^\d{3}$/.test(value)) {
        return value;
    }
    return undefined;
}

function isPublished(row: database.GradeDistribution): boolean {
    const values = [row.A, row.B, row.C, row.D, row.F, row.average];
    return values.every((value) => typeof value === "number" && Number.isFinite(value));
}

function pickDistribution(
    rows: database.GradeDistribution[],
    semester: string | undefined,
    id2: string | undefined,
): database.GradeDistribution | null {
    const published = rows.filter(isPublished);
    if (published.length === 0) {
        return null;
    }

    let pool = published;
    if (id2) {
        const matched = pool.filter((row) => row.id2 === id2);
        if (matched.length > 0) {
            pool = matched;
        }
    }
    if (semester) {
        const matched = pool.filter((row) => row.semester === semester);
        if (matched.length === 0) {
            return null;
        }
        return matched[0];
    }
    return pool[0];
}

async function findDistribution(id1: string, year: string, semester: string | undefined, id2: string | undefined): Promise<database.GradeDistribution | null> {
    if (semester && id2) {
        const specific = await database.getGradeDistribution({ id1, year, semester, id2 });
        const picked = pickDistribution(specific, semester, id2);
        if (picked) {
            return picked;
        }
    }
    if (semester) {
        const bySemester = await database.getGradeDistribution({ id1, year, semester });
        return pickDistribution(bySemester, semester, id2);
    }
    if (id2) {
        const byClass = await database.getGradeDistribution({ id1, year, id2 });
        const picked = pickDistribution(byClass, undefined, id2);
        if (picked) {
            return picked;
        }
    }
    const broad = await database.getGradeDistribution({ id1, year });
    return pickDistribution(broad, undefined, id2);
}

function distributionMarkup(row: database.GradeDistribution, grade: string): [string, number] {
    let gpa = 0.0;
    const grades = [
        `A: ${row.A.toFixed(1)}%`,
        `B: ${row.B.toFixed(1)}%`,
        `C: ${row.C.toFixed(1)}%`,
        `D: ${row.D.toFixed(1)}%`,
        `F: ${row.F.toFixed(1)}%`,
    ];
    if (grade === "A") {
        grades[0] = "<span style=\"text-decoration:underline;color:blue;\">" + grades[0] + "</span>";
        gpa = 4.0;
    } else if (grade === "B") {
        grades[1] = "<span style=\"text-decoration:underline;color:blue;\">" + grades[1] + "</span>";
        gpa = 3.0;
    } else if (grade === "C") {
        grades[2] = "<span style=\"text-decoration:underline;color:blue;\">" + grades[2] + "</span>";
        gpa = 2.0;
    } else if (grade === "D") {
        grades[3] = "<span style=\"text-decoration:underline;color:blue;\">" + grades[3] + "</span>";
        gpa = 1.0;
    } else if (grade === "F") {
        grades[4] = "<span style=\"text-decoration:underline;color:blue;\">" + grades[4] + "</span>";
        gpa = 0.0;
    }

    const score = grade !== ""
        ? `取得したGP: <span style="color:red;">${gpa.toFixed(1)}</span>　(平均GP: <span style="color:green;">${row.average.toFixed(1)}</span>)`
        : "";
    return [score + "<br />" + grades.join("　"), row.average];
}

async function getGradeDistributionTable(id: string, year: string, grade: string, semester: string | undefined, id2: string | undefined): Promise<[string, number | undefined]> {
    const row = await findDistribution(id, year, semester, id2);
    if (!row) {
        return ["", undefined];
    }
    return distributionMarkup(row, grade);
}

function appendAverage(gpaSum: number, subjectCounter: number) {
    if (subjectCounter <= 0) {
        return;
    }
    const gpaAveAll = gpaSum / subjectCounter;
    if (!Number.isFinite(gpaAveAll)) {
        return;
    }
    const summary = document.querySelectorAll(".even").item(1)?.children[1];
    if (!summary) {
        return;
    }
    summary.innerHTML = summary.innerHTML + "<br />(受講した科目全体の平均GPA: " + gpaAveAll.toFixed(2) + ")";
}

// DUETの成績ページに情報追加
export function addGradeDistributionToDUET() {
    const topicPath = document.querySelector("#header #topic_path a");
    if (topicPath?.textContent?.trim() !== "成績確認") {
        return;
    }

    const rows = document.querySelectorAll(".curriculum tbody tr");

    const updateRows = async () => {
        let gpaSum = 0;
        let subjectCounter = 0;

        for (const tr of rows) {
            const credit = tr.children[3]?.textContent?.trim() ?? "";
            const grade = tr.children[4]?.textContent?.trim() ?? "";
            const buttonHost = tr.children[6]?.children[0];
            if (!buttonHost || buttonHost.children.length !== 1) {
                continue;
            }
            const onclick = buttonHost.children[0]?.children[0]?.getAttribute("onclick") ?? "";
            if (!onclick) {
                continue;
            }

            const args = onclick.split("'");
            const id = args[7] ?? "";
            const year = args[3] ?? "";
            if (!id || !year) {
                continue;
            }

            const semester = semesterFromRow(tr);
            const id2 = classCode(args[9]);
            const [info, gpaAve] = await getGradeDistributionTable(id, year, grade, semester, id2);
            if (gpaAve === undefined || !info) {
                continue;
            }

            const nameCell = tr.children[2];
            if (nameCell) {
                nameCell.innerHTML = nameCell.innerHTML + "<br />" + info;
            }

            const creditNumber = Number(credit);
            if (Number.isFinite(creditNumber)) {
                gpaSum += gpaAve * creditNumber;
                subjectCounter += creditNumber;
            }
        }

        return { gpaSum, subjectCounter };
    };

    void (async () => {
        const { gpaSum, subjectCounter } = await updateRows();
        appendAverage(gpaSum, subjectCounter);
    })();
}
