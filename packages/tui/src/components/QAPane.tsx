import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { QAPaneProps } from '../types/index.js';

export const QAPane: React.FC<QAPaneProps> = ({ questions, onSubmit }) => {
  const [qIdx, setQIdx] = useState(0);
  const [optIdx, setOptIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const currentQuestion = questions[qIdx];
  const options = currentQuestion?.options ?? [];
  const isText = Boolean(currentQuestion && options.length === 0);
  const textValue = currentQuestion ? (answers[currentQuestion.id] ?? '') : '';

  useInput((input, key) => {
    if (!currentQuestion) return;

    if (isText) {
      if (key.return) {
        const trimmed = textValue.trim();
        if (!currentQuestion.optional && trimmed.length === 0) return;
        const newAnswers = { ...answers, [currentQuestion.id]: trimmed };
        setAnswers(newAnswers);
        if (qIdx < questions.length - 1) {
          setQIdx(prev => prev + 1);
          setOptIdx(0);
        } else {
          onSubmit(newAnswers);
        }
      } else if (key.backspace || key.delete) {
        setAnswers(prev => ({ ...prev, [currentQuestion.id]: textValue.slice(0, -1) }));
      } else if (key.leftArrow && textValue.length === 0) {
        setQIdx(prev => Math.max(0, prev - 1));
        setOptIdx(0);
      } else if (input && !key.ctrl && !key.meta) {
        setAnswers(prev => ({ ...prev, [currentQuestion.id]: textValue + input }));
      }
      return;
    }

    if (key.upArrow) {
      setOptIdx(prev => (prev - 1 + options.length) % options.length);
    } else if (key.downArrow) {
      setOptIdx(prev => (prev + 1) % options.length);
    } else if (key.leftArrow) {
      // Go to previous question
      setQIdx(prev => Math.max(0, prev - 1));
      setOptIdx(0);
    } else if (key.rightArrow) {
      // Go to next question
      setQIdx(prev => Math.min(questions.length - 1, prev + 1));
      setOptIdx(0);
    } else if (key.return) {
      const selectedOption = options[optIdx];
      const newAnswers = {
        ...answers,
        [currentQuestion.id]: selectedOption
      };
      setAnswers(newAnswers);

      // Check if all questions are answered
      const allAnswered = questions.every(q => q.id in newAnswers || q.id === currentQuestion.id);
      
      if (qIdx < questions.length - 1) {
        setQIdx(prev => prev + 1);
        setOptIdx(0);
      } else if (allAnswered) {
        // If last question and all answered, submit!
        const finalAnswers = { ...newAnswers, [currentQuestion.id]: selectedOption };
        onSubmit(finalAnswers);
      }
    }
  });

  if (questions.length === 0 || !currentQuestion) {
    return null;
  }

  return (
    <Box 
      flexDirection="column" 
      borderStyle="single" 
      borderColor="cyan"
      padding={1}
      width="100%"
    >
      <Box justifyContent="space-between" marginBottom={1}>
        <Text color="cyan" bold>❓ Grok Build Q&A Mode</Text>
        <Text dimColor>Waiting on answers for {questions.length} questions</Text>
      </Box>

      {/* Longer text to read before choosing, such as a plan to approve. */}
      {currentQuestion.detail ? (
        <Box marginBottom={1}>
          <Text>{currentQuestion.detail}</Text>
        </Box>
      ) : null}

      <Box marginBottom={1}>
        <Text bold color="yellow">Question [{qIdx + 1}/{questions.length}]: {currentQuestion.question}</Text>
      </Box>

      {isText ? (
        <Box paddingLeft={2} marginBottom={1}>
          <Text color="cyan">&gt; </Text>
          {textValue ? (
            <Text>{textValue}</Text>
          ) : (
            <Text dimColor>{currentQuestion.placeholder || (currentQuestion.optional ? 'Optional — press Enter to skip' : 'Type your answer...')}</Text>
          )}
        </Box>
      ) : (
        <Box flexDirection="column" marginBottom={1}>
          {options.map((opt, idx) => {
            const isSelected = idx === optIdx;
            const isAnswered = answers[currentQuestion.id] === opt;
            
            let prefix = '○ ';
            if (isSelected) prefix = '● ';
            if (isAnswered) prefix = '✓ ';

            let color = 'gray';
            if (isSelected) color = 'cyan';
            else if (isAnswered) color = 'green';

            return (
              <Box key={idx} paddingLeft={2}>
                <Text color={color} bold={isSelected}>
                  {prefix}{idx + 1} {opt}
                </Text>
              </Box>
            );
          })}
        </Box>
      )}

      <Box justifyContent="space-between" marginTop={1}>
        <Text dimColor>
          {isText
            ? `Type answer  •  Enter: ${currentQuestion.optional ? 'submit/skip' : 'submit'}`
            : '↑/↓: navigate options  •  ←/→: switch questions  •  Enter: select'}
        </Text>
        {!isText && answers[currentQuestion.id] && (
          <Text color="green" bold>Saved: {answers[currentQuestion.id]}</Text>
        )}
      </Box>
    </Box>
  );
};
