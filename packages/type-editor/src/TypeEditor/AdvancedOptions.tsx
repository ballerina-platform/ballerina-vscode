import React, { useState } from 'react';
import { Button, CheckBox, Codicon } from '@wso2/ui-toolkit';
import { Type } from '@wso2/ballerina-core';
import { AssistMark, SectionChanges } from '@wso2/ballerina-side-panel';

interface AdvancedOptionsProps {
    type: Type;
    onChange: (type: Type) => void;
}

enum TypeNodeKind {
    RECORD = "RECORD",
    ENUM = "ENUM",
    CLASS = "CLASS",
    UNION = "UNION",
    ARRAY = "ARRAY"
}

const TYPE_FLAGS = [["isReadOnly", "Readonly Type"], ["isPublic", "Accessible by Other Integrations"]] as const;

export function AdvancedOptions({ type, onChange }: AdvancedOptionsProps) {
    const [isExpanded, setIsExpanded] = useState<boolean>(false);

    return (
        <div>
            <div
                style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '15px', marginBottom: '5px', cursor: 'pointer' }}
                onClick={() => setIsExpanded(!isExpanded)}
            >
                <Button
                    appearance='icon'
                    onClick={(e) => {
                        e.stopPropagation();
                        setIsExpanded(!isExpanded);
                    }}
                >
                    <Codicon name={isExpanded ? "chevron-up" : "chevron-down"} />
                </Button>
                <span>Advanced Options</span>
                <SectionChanges keys={["isReadOnly", "isPublic"]} onReveal={() => setIsExpanded(true)} />
            </div>
            {isExpanded && (
                <>
                    {type.codedata.node === TypeNodeKind.RECORD && <CheckBox
                        sx={{ border: 'none', padding: '5px' }}
                        label="Allow Additional Fields"
                        checked={type?.allowAdditionalFields === true}
                        onChange={(checked: boolean) => {
                            onChange({ ...type, allowAdditionalFields: checked });
                        }}
                    />}
                    {TYPE_FLAGS.map(([key, label]) => (
                        <div key={key}>
                            <CheckBox
                                sx={{ border: 'none', padding: '5px' }}
                                label={label}
                                checked={type?.properties?.[key]?.value === "true"}
                                onChange={(checked: boolean) => {
                                    onChange({
                                        ...type,
                                        properties: {
                                            ...type.properties,
                                            [key]: {
                                                ...type.properties?.[key],
                                                value: checked ? "true" : "false"
                                            }
                                        }
                                    });
                                }}
                            />
                            <AssistMark fieldKey={key} />
                        </div>
                    ))}
                </>
            )}
        </div>
    );
}
