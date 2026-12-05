import ts from 'typescript'

const letters = 'ABCD'

function courseIdFrom(value) {
  if (typeof value !== 'string' || !/^[a-z]{2,8}\s*\d{3}$/i.test(value.trim())) {
    throw new Error('Course ID must contain a course prefix and three digits.')
  }
  return value.replace(/\s+/g, '').toLowerCase()
}

// NFC deliberately preserves case, mathematical symbols, and superscripts.
// Only typographic quotes/hyphens and spaced prose dashes are interchangeable.
function comparableText(value) {
  return value.normalize('NFC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010\u2011]/g, '-')
    .replace(/\s+[\u2013\u2014]\s+/g, ' - ')
    .replace(/\s+/gu, ' ').trim()
}

function displayText(value) {
  return value.normalize('NFC').replace(/\r\n?/g, '\n').trim()
}

function unwrap(node) {
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
    node = node.expression
  }
  return node
}

function staticLiteral(node, sourceFile) {
  node = unwrap(node)
  const fail = message => {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
    throw new Error(`${sourceFile.fileName}:${line + 1}: ${message}`)
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isNumericLiteral(node)) return Number(node.text)
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false
  if (node.kind === ts.SyntaxKind.NullKeyword) return null
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    const operand = staticLiteral(node.operand, sourceFile)
    if (typeof operand !== 'number') return fail('Only numeric literal negation is supported.')
    return -operand
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(element => staticLiteral(element, sourceFile))
  if (ts.isObjectLiteralExpression(node)) {
    const value = Object.create(null)
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property) || ts.isComputedPropertyName(property.name)) {
        return fail('Question objects must contain explicit, noncomputed literal properties.')
      }
      if (!ts.isIdentifier(property.name) && !ts.isStringLiteral(property.name) && !ts.isNumericLiteral(property.name)) {
        return fail('Unsupported object property name.')
      }
      const key = property.name.text
      if (Object.hasOwn(value, key)) return fail(`Duplicate object property: ${key}.`)
      value[key] = staticLiteral(property.initializer, sourceFile)
    }
    return value
  }
  return fail(`Only static literal data is allowed; found ${ts.SyntaxKind[node.kind]}.`)
}

function assignedCourse(node) {
  node = unwrap(node)
  if (!ts.isElementAccessExpression(node) || !node.argumentExpression) return null
  const target = unwrap(node.expression)
  const isQuestionBank = ts.isPropertyAccessExpression(target)
    && ts.isIdentifier(target.expression) && target.expression.text === 'window'
    && target.name.text === 'questionBank'
  if (!isQuestionBank || !ts.isStringLiteral(node.argumentExpression)) return null
  try { return courseIdFrom(node.argumentExpression.text) } catch { return null }
}

/** Extract literal banks without importing, evaluating, or executing source code.
 * Source indices are zero-based; source lines are one-based.
 * Unsupported expressions in a bank fail explicitly instead of being skipped.
 */
export function extractQuestionBanks(text, fileName = 'questions.js') {
  const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  if (sourceFile.parseDiagnostics.length) {
    const diagnostic = sourceFile.parseDiagnostics[0]
    const { line } = sourceFile.getLineAndCharacterOfPosition(diagnostic.start ?? 0)
    throw new Error(`${fileName}:${line + 1}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`)
  }
  const banks = []
  const addBank = (courseId, initializer) => {
    const arrayNode = unwrap(initializer)
    const values = staticLiteral(arrayNode, sourceFile)
    if (!ts.isArrayLiteralExpression(arrayNode) || !Array.isArray(values)) {
      throw new Error(`${fileName}: ${courseId} question bank must be a literal array.`)
    }
    const questions = values.map((value, sourceIndex) => {
      const node = arrayNode.elements[sourceIndex]
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`${fileName}:${line + 1}: Question must be an object.`)
      }
      return {
        question: value.question,
        options: value.options,
        answer: value.answer,
        explanation: value.explanation,
        ...(value.topicId === undefined ? {} : { topicId: value.topicId }),
        sourceIndex,
        sourceLine: line + 1,
      }
    })
    banks.push({ courseId, questions })
  }
  const visit = node => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const candidate = node.name.text.replace(/^questionBank/i, '')
      if (/^[a-z]{2,8}\d{3}$/i.test(candidate)) addBank(courseIdFrom(candidate), node.initializer)
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const courseId = assignedCourse(node.left)
      if (courseId) addBank(courseId, node.right)
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return banks
}

/** Identity includes the course, case-sensitive stem, and unordered option set. */
export function questionKey(record) {
  return JSON.stringify([
    courseIdFrom(record.courseId),
    comparableText(record.question),
    record.options.map(comparableText).sort(),
  ])
}

function validatedRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('Question must be an object.')
  const courseId = courseIdFrom(record.courseId)
  if (typeof record.question !== 'string' || !record.question.trim()) throw new Error('Question text is empty or is not a string.')
  if (!Array.isArray(record.options) || record.options.length < 2 || record.options.length > 4) {
    throw new Error('Question must have two to four options.')
  }
  if (record.options.some(option => typeof option !== 'string' || !option.trim())) {
    throw new Error('Every option must be a nonempty string.')
  }
  const options = record.options.map(displayText)
  if (new Set(options.map(comparableText)).size !== options.length) throw new Error('Question has duplicate options.')
  let answerIndex
  if (typeof record.answer === 'number' && Number.isInteger(record.answer)) answerIndex = record.answer
  else if (typeof record.answer === 'string' && /^[a-d]$/i.test(record.answer.trim())) {
    answerIndex = letters.indexOf(record.answer.trim().toUpperCase())
  } else throw new Error('Answer must be a zero-based integer or a letter A–D.')
  if (answerIndex < 0 || answerIndex >= options.length) throw new Error('Answer does not identify an available option.')
  if (record.explanation !== undefined && typeof record.explanation !== 'string') throw new Error('Explanation must be a string when supplied.')
  for (const field of ['topicId', 'topicName']) {
    if (record[field] !== undefined && (typeof record[field] !== 'string' || !record[field].trim())) {
      throw new Error(`${field} must be a nonempty string when supplied.`)
    }
  }
  const sources = record.sources ?? (record.source ? [record.source] : [])
  if (!Array.isArray(sources) || !sources.length || sources.some(source => !source
    || typeof source.repository !== 'string' || !source.repository.trim()
    || typeof source.file !== 'string' || !source.file.trim()
    || !Number.isInteger(source.index) || source.index < 0
    || (source.line !== undefined && (!Number.isInteger(source.line) || source.line < 1)))) {
    throw new Error('Question must have source provenance with repository, file, and a zero-based index.')
  }
  const normalized = {
    ...record,
    courseId,
    question: displayText(record.question),
    options,
    answer: letters[answerIndex],
    sources: sources.map(source => ({ ...source })),
  }
  delete normalized.source
  if (record.explanation !== undefined) normalized.explanation = displayText(record.explanation)
  return normalized
}

function uniqueSources(records) {
  const sources = new Map()
  for (const record of records) for (const source of record.sources) {
    const key = JSON.stringify([source.repository, source.commit ?? null, source.file, source.index, source.line ?? null])
    if (!sources.has(key)) sources.set(key, { ...source })
  }
  return [...sources.values()]
}

/** Merge validated banks. Conflicting answer groups are held out completely.
 * Each removed duplicate retains its own normalized record and provenance.
 */
export function mergeQuestions(records) {
  if (!Array.isArray(records)) throw new TypeError('Question records must be an array.')
  const grouped = new Map()
  const invalid = []
  for (const record of records) {
    try {
      const normalized = validatedRecord(record)
      const key = questionKey(normalized)
      if (!grouped.has(key)) grouped.set(key, [])
      grouped.get(key).push(normalized)
    } catch (error) {
      invalid.push({ record, reason: error.message })
    }
  }
  const questions = []
  const duplicates = []
  const conflicts = []
  for (const [key, variants] of grouped) {
    const correctAnswer = record => comparableText(record.options[letters.indexOf(record.answer)])
    const first = variants[0]
    if (new Set(variants.map(correctAnswer)).size > 1) {
      conflicts.push({
        key,
        courseId: first.courseId,
        question: first.question,
        options: [...first.options],
        variants: variants.map(record => ({ ...record, correctAnswer: correctAnswer(record) })),
        sources: uniqueSources(variants),
      })
      continue
    }
    const representative = { ...first, options: [...first.options], sources: uniqueSources(variants) }
    if (!representative.explanation) {
      const explanation = variants.find(record => record.explanation)?.explanation
      if (explanation) representative.explanation = explanation
    }
    questions.push(representative)
    for (const record of variants.slice(1)) {
      duplicates.push({ key, courseId: first.courseId, record, keptSource: { ...first.sources[0] }, reason: 'Same question, option set, and correct answer.' })
    }
  }
  return { questions, duplicates, conflicts, invalid }
}
